// The V5 space entries of the four unlit avatar effects (custom/interior/invisibleavatar.fx, auraavatar.fx,
// auraavatar2.fx and materialcollapsed.fx) against the shipped res:/graphics/effect.dx11/managed/interior/avatar/
// invisibleavatar, auraavatar, auraavatar2 and materialcollapsed .sm_depth containers, translated to WGSL by the format
// reader, on Dawn through support/skinSpaceDawn.js.
//
// None reads a light, so each writes what the shipped stage writes, and each is compared whole: the shipped Main
// vertex and pixel stages against ours, drawing the same skinned grid (support/skinSpaceDawn.js makeGrid, or a grid of
// the same shape carrying a material index), each side's per-frame and per-object constants at its own registers. The
// targets are compared channel for channel over the pixels both keep, with the fragment position's depth alongside, so
// the placement, the push along the normal, the varyings, the samples and the discard are all in it.
// - invisibleavatar: the shipped pass writes no colour and no depth (ColorWriteEnable 0, ZEnable false); its pixel
//   stage writes red, which the pass discards. Ours: the same states, the same red, the mesh placed by WorldMat
//   unskinned at the same depth.
// - auraavatar: the skin pushed out by AuraSize centimetres, AuraTexture and AuraColor at the bind-pose x and y, faded by
//   BlurMask and the distance from ( 0, 1.3, 0 ), discarding alpha 0 or less.
// - auraavatar2: pushed out, AuraTexture times AuraColor times BlurMask at the pushed-out world x and y scaled by
//   AuraDensity (both maps wrap, so both sides wrap), faded where the skin faces the eye by FresnelExp, times 5.
// - materialcollapsed: each triangle's material index from its third texture-coordinate set picks its cut-mask
//   influence and two library IDs from the per-material arrays.
// - The Main pass states of each, ours against the shipped, by name.
// - Negative controls change one input of ours and must differ.
// Not compared: the samplers' linear and anisotropic filtering (both sides sample at the nearest texel here); the
// shipped invisible vertex stage's sun diffuse, highlight and reflection outputs, which its pixel stage never reads.
//
// The harness's device and resources come from its setup, run here on the tattoo effect, whose Main is drawn once to
// show the device is live; the four effects are compiled and translated after it.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "@carbonenginejs/resources/formats/carbonEffect";
import { emitRenderState } from "../../node_modules/@carbonenginejs/resources/src/formats/carbonEffect/core/render-states.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import {
    W, H, SENTINEL, hash, texture, setup, compileOurs, translateShipped,
    draw, pipeline, uniformBuffer, registers, localConstants, makeGrid, GRID_LAYOUT, sceneRegisters
} from "./support/skinSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const ROOT = "res:/graphics/effect.dx11/managed/interior/avatar/";
const NAMES = [ "invisibleavatar", "auraavatar", "auraavatar2", "materialcollapsed" ];

// The harness's setup, on the tattoo effect, for the device.
const TATTOO_SOURCE = `
#include "skinnedavatartattoobrdf.fx"

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarTattooMainPS();
    }
}
`;
const { skip, pipelines } = await setup({ shipped: `${ROOT}skinnedavatartattoobrdf.sm_depth`, path: "/custom/interior/interior-avatar-classc-device-tap.fx", source: TATTOO_SOURCE, tapShipped: pixel => pixel, lit: "Main", material: {}, shippedTextures: [], makeMaps: () => ({ maps: {}, nanNormal: [] }) });
const measured = [];

// Each effect's sides, and both containers' Main pass states by name.
const effects = {};
if (!skip)
{
    const resources = await clientResources();
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const statesOf = analysis =>
    {
        const out = {};
        const values = analysis.effectDescription.techniques.find(t => t.name === "Main").passes[0].renderStateValues;
        for (let k = 0; k < values.length; k++)
        {
            const state = emitRenderState({ key: values[k].state, value: values[k].value });
            out[state.name] = state.valueName === undefined ? state.value : state.valueName;
        }
        return out;
    };
    for (let i = 0; i < NAMES.length; i++)
    {
        const name = NAMES[i];
        const path = `${ROOT}${name}.sm_depth`;
        const bytes = await resources.Read(path);
        const file = `/custom/interior/${name}.fx`;
        const compiled = CompileEffectFile(file, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
        effects[name] = {
            shipped: translateShipped(bytes, path).get("Main"),
            ours: compileOurs(`/custom/interior/interior-avatar-classc-${name}.fx`, `#include "${name}.fx"\n`).get("Main"),
            states: { shipped: statesOf(readEffectAnalysis(bytes, { source: path })), ours: statesOf(readEffectAnalysis(compiled.bytes, { source: file })) }
        };
    }
}

// ---------------------------------------------------------------- the scene and the grids
/**
 * The per-frame and per-object vertex constants of each side: the shipped skinned stages' cb1 (inverse view, view
 * projection) and cb3 (joints, world), the shipped unskinned stage's cb3 (the world's columns at 0), and ours (the
 * space scene's per-frame data and CharacterSkinnedObjectDataVS).
 *
 * @returns {{ shippedFrame: GPUBuffer, shippedSkinned: GPUBuffer, shippedWorld: GPUBuffer, oursFrame: GPUBuffer, oursObject: GPUBuffer }}
 *   The buffers.
 */
function sceneBuffers()
{
    const scene = sceneRegisters();
    const rows = (matrix, first) => Object.fromEntries(matrix.map((r, i) => [ first + i, r ]));
    const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 240 + +r, v ]));
    return {
        shippedFrame: uniformBuffer(registers(10, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 6) })),
        shippedSkinned: uniformBuffer(registers(212, { ...scene.joints, ...rows(scene.world, 207) })),
        // The unskinned stage reads world = ( dot( p, cb3[0] ), dot( p, cb3[1] ), dot( p, cb3[2] ) ): the columns of the
        // row-vector world matrix whose rows the skinned stages read.
        shippedWorld: uniformBuffer(registers(4, { 0: scene.world.map(r => r[0]), 1: scene.world.map(r => r[1]), 2: scene.world.map(r => r[2]) })),
        oursFrame: uniformBuffer(registers(46, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 4), ...rows(scene.viewProjection, 28) })),
        oursObject: uniformBuffer(registers(475, { ...scene.joints, ...rows(scene.world, 231), ...lastJoints, ...rows(scene.world, 471) }))
    };
}

/**
 * A stage's constants: its defaults with some set by name, sized as its WGSL declares cb0.
 *
 * @param {{ constants: object[], defaults: Uint8Array }} stage The stage's constants and defaults.
 * @param {string} code The stage's WGSL.
 * @param {Object<string, number[]>} values The constants to set.
 * @returns {GPUBuffer} The buffer.
 */
function constantsOf(stage, code, values)
{
    const match = /var<uniform> cb0\s*:\s*array<vec4<f32>, (\d+)>/u.exec(code);
    const data = new Float32Array(Math.max(1, match ? +match[1] : 1) * 4);
    new Uint8Array(data.buffer).set(stage.defaults.subarray(0, Math.min(stage.defaults.byteLength, data.byteLength)));
    for (let i = 0; i < stage.constants.length; i++)
    {
        const value = values[stage.constants[i].name];
        if (value) data.set(value.map(Math.fround), stage.constants[i].offset / 4);
    }
    return uniformBuffer(data);
}

/**
 * A pixel stage's WGSL with a second target holding the fragment position.
 *
 * @param {string} pixel The pixel WGSL.
 * @returns {string} The WGSL, writing @builtin(position) to location 1.
 */
function withPosition(pixel)
{
    let code = pixel.replace(/struct FragmentOutput\s*\{/u, "struct FragmentOutput\n{\n    @location(1) cjsFragPosition: vec4<f32>,");
    const entry = /@fragment\s*fn main\(([^)]*)\)/u.exec(code);
    const args = entry[1].trim();
    code = code.replace(entry[0], `@fragment\nfn main(${args.length ? `${args}, ` : ""}@builtin(position) cjsPosition: vec4<f32>)`);
    // The entry point is the last function: its last return takes the position, through a copy, as the return can be
    // of the coverage discard's immutable output inside its block.
    const last = /\n([ \t]*)return (\w+);((?:\s*\})+\s*)$/u.exec(code);
    assert.ok(last, "the entry point's return");
    return code.slice(0, last.index) + `\n${last[1]}var cjsPositioned = ${last[2]};\n${last[1]}cjsPositioned.cjsFragPosition = cjsPosition;\n${last[1]}return cjsPositioned;${last[3]}`;
}

/**
 * A pipeline for a vertex and pixel pair drawing a vertex buffer, with the fragment position as a second target where
 * the pixel stage takes no position of its own (a second @builtin(position) input is not allowed).
 *
 * @param {{ vertex: string, pixel: string }} stages The stages.
 * @param {object[]} buffers The vertex buffer layout.
 * @returns {Promise<object>} The pipeline.
 */
function gridPipeline(stages, buffers)
{
    if (stages.pixel.includes("@builtin(position)")) return pipeline(stages.vertex, stages.pixel, { buffers, targets: 1 });
    return pipeline(stages.vertex, withPosition(stages.pixel), { buffers, targets: 2 });
}

/**
 * A grid of the makeGrid shape whose every triangle carries a material index in its third texture-coordinate set, k +
 * 0.25 for triangle k modulo 32; per vertex 26 floats: makeGrid's 24, then the index twice.
 *
 * @returns {Promise<{ buffer: GPUBuffer, count: number, layout: (location: number) => object[] }>} The triangles, and a
 *   layout putting the index at a shader location.
 */
async function materialGrid()
{
    const device = await getDevice();
    const GRID = 12;
    const joints = [ 3, 17, 40, 68 ];
    const vertex = (i, j) =>
    {
        const u = i / GRID, v = j / GRID, x = u * 2 - 1, y = v * 2 - 1;
        const w = [ 0.1 + u, 0.1 + v, 0.3, 0.2 ];
        const s = w[0] + w[1] + w[2] + w[3];
        return { p: [ x, y, 0.3 * Math.sin(2.1 * x) * Math.cos(1.3 * y) ], w: [ w[0] / s, w[1] / s, w[2] / s, w[3] / s ], uv0: [ u, v ], uv1: [ v, 1 - u ], n: [ 0.2 * x, -0.1 * y, 1 ], t: [ 1, 0.1 * y, -0.2 ], b: [ 0.05, 1, 0.1 * x ] };
    };
    const corners = [];
    for (let j = 0; j < GRID; j++)
    {
        for (let i = 0; i < GRID; i++)
        {
            const quad = [ [ 0, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 0 ], [ 1, 1 ], [ 0, 1 ] ];
            for (let k = 0; k < quad.length; k++) corners.push(vertex(i + quad[k][0], j + quad[k][1]));
        }
    }
    const data = new ArrayBuffer(corners.length * 104);
    const floats = new Float32Array(data), uints = new Uint32Array(data);
    for (let k = 0; k < corners.length; k++)
    {
        const g = corners[k], o = k * 26, material = (Math.floor(k / 3) % 32) + 0.25;
        floats.set([ ...g.p, ...g.w ], o);
        uints.set(joints, o + 7);
        floats.set([ ...g.uv0, ...g.n, ...g.t, ...g.b, ...g.uv1, material, material ], o + 11);
    }
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    const layout = location =>
    {
        const attributes = [];
        for (let i = 0; i < GRID_LAYOUT[0].attributes.length; i++) if (GRID_LAYOUT[0].attributes[i].shaderLocation !== location) attributes.push(GRID_LAYOUT[0].attributes[i]);
        attributes.push({ shaderLocation: location, offset: 96, format: "float32x2" });
        return [ { arrayStride: 104, attributes } ];
    };
    return { buffer, count: corners.length, layout };
}

/**
 * The shader location of a vertex input, by its name in our WGSL or its location in the shipped WGSL.
 *
 * @param {string} vertex Our vertex WGSL.
 * @param {string} name The input's name.
 * @returns {number} The location.
 */
function oursLocation(vertex, name)
{
    return +new RegExp(`@location\\((\\d+)\\) cjs__${name}_p\\d{4} : `, "u").exec(vertex)[1];
}

/**
 * A W by H rgba32float map of random texels.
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
        data.set([ hash(x, y, seed), hash(x, y, seed + 1), hash(x, y, seed + 2), hash(x, y, seed + 3) ], p * 4);
    }
    return texture("rgba32float", W, H, data, 16);
}

/**
 * Compares two draws' colour, and depth where both have the fragment position, over the pixels both keep.
 *
 * @param {Float32Array[]} a The shipped targets: colour, and the fragment position where drawn.
 * @param {Float32Array[]} b Ours.
 * @returns {{ kept: number, covOnlyOne: number, nonFinite: number, colour: number, depth: number, over: number }} The
 *   comparison: the largest colour and depth differences, the channels over 1e-5 relative plus 1e-6.
 */
function compare(a, b)
{
    const r = { kept: 0, covOnlyOne: 0, nonFinite: 0, colour: 0, depth: 0, over: 0 };
    const positions = a.length > 1 && b.length > 1;
    const coverA = positions ? a[1] : a[0], coverB = positions ? b[1] : b[0];
    for (let p = 0; p < W * H; p++)
    {
        const keptA = coverA[p * 4] !== SENTINEL, keptB = coverB[p * 4] !== SENTINEL;
        if (keptA !== keptB) { r.covOnlyOne++; continue; }
        if (!keptA) continue;
        r.kept++;
        for (let k = 0; k < 4; k++)
        {
            const x = a[0][p * 4 + k], y = b[0][p * 4 + k];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y);
            r.colour = Math.max(r.colour, d);
            if (d > 1e-5 * Math.max(Math.abs(x), Math.abs(y)) + 1e-6) r.over++;
        }
        if (positions) r.depth = Math.max(r.depth, Math.abs(a[1][p * 4 + 2] - b[1][p * 4 + 2]));
    }
    return r;
}

/**
 * Asserts a comparison keeps the same pixels, some of them, with the same colour and depth.
 *
 * @param {string} name The case.
 * @param {object} r The comparison.
 * @param {number} [least] The fewest pixels kept.
 */
function assertMatch(name, r, least = 300)
{
    assert.equal(r.covOnlyOne, 0, name);
    assert.ok(r.kept >= least, `${name}: ${r.kept} pixels kept`);
    assert.equal(r.nonFinite, 0, name);
    assert.equal(r.over, 0, `${name}: largest colour difference ${r.colour}`);
    assert.ok(r.depth <= 1e-6, `${name}: depth off by ${r.depth}`);
}

/**
 * Asserts our Main pass's states equal the shipped Main's, by name; an alpha test, which D3D11 does not apply, aside.
 *
 * @param {string} name The effect.
 */
function assertStates(name)
{
    const { shipped, ours } = effects[name].states;
    const names = Object.keys(shipped);
    for (let i = 0; i < names.length; i++)
    {
        if (names[i] === "RS_ALPHATESTENABLE" || names[i] === "RS_ALPHAREF" || names[i] === "RS_ALPHAFUNC") continue;
        assert.equal(ours[names[i]], shipped[names[i]], `${name} ${names[i]}`);
    }
}

// ---------------------------------------------------------------- tests
test("the harness is live: the tattoo's Main draws through it", { skip }, () =>
{
    assert.ok(pipelines.shippedMain && pipelines.oursMain);
});

test("invisibleavatar: the same states (no colour, no depth), the same red, the mesh placed by WorldMat at the same depth", { skip }, async () =>
{
    const { shipped, ours } = effects.invisibleavatar;
    measured.push([ "invisibleavatar states", 0, effects.invisibleavatar.states ]);
    assertStates("invisibleavatar");
    assert.equal(effects.invisibleavatar.states.shipped.RS_COLORWRITEENABLE, effects.invisibleavatar.states.ours.RS_COLORWRITEENABLE);
    const grid = makeGrid();
    const s = sceneBuffers();
    const a = await draw(await gridPipeline(shipped, GRID_LAYOUT), { cb1: s.shippedFrame, cb3: s.shippedWorld }, { vertexBuffer: grid.buffer, vertexCount: grid.count });
    const b = await draw(await gridPipeline(ours, GRID_LAYOUT), { cb1: s.oursFrame, cb3: s.oursObject }, { vertexBuffer: grid.buffer, vertexCount: grid.count });
    const r = compare(a, b);
    let red = 0;
    for (let p = 0; p < W * H; p++) if (b[0][p * 4] === 1 && b[0][p * 4 + 1] === 0 && b[0][p * 4 + 2] === 0 && b[0][p * 4 + 3] === 1) red++;
    measured.push([ "invisibleavatar", 0, { ...r, red } ]);
    assertMatch("invisibleavatar", r);
    assert.equal(red, r.kept);
});

/**
 * Draws an aura effect on the skinned grid, both sides, with its constants and maps.
 *
 * @param {string} name The effect.
 * @param {Object<string, number[]>} material The constants, the same on both sides.
 * @param {{ ours?: Object<string, number[]>, sampler?: GPUSampler }} [options] Our side's overrides, and the samplers.
 * @returns {Promise<object>} The comparison.
 */
async function drawAura(name, material, { ours: overrides = {}, sampler } = {})
{
    const { shipped, ours } = effects[name];
    const grid = makeGrid();
    const s = sceneBuffers();
    const maps = { BlurMask: randomMap(101), AuraTexture: randomMap(202) };
    const samplers = sampler ? { "pixel:s0": sampler, "pixel:s1": sampler, BlurMaskSampler: sampler } : {};
    const oursMaterial = { ...material, ...overrides };
    const a = await draw(await gridPipeline(shipped, GRID_LAYOUT), {
        "vertex:cb0": constantsOf(shipped.vertexConstants, shipped.vertex, material), "pixel:cb0": constantsOf(shipped, shipped.pixel, material),
        cb1: s.shippedFrame, cb3: s.shippedSkinned, t0: maps.BlurMask, t1: maps.AuraTexture, ...samplers
    }, { vertexBuffer: grid.buffer, vertexCount: grid.count });
    const b = await draw(await gridPipeline(ours, GRID_LAYOUT), {
        "vertex:cb0": constantsOf(ours.vertexConstants, ours.vertex, oursMaterial), "pixel:cb0": constantsOf(ours, ours.pixel, oursMaterial),
        cb1: s.oursFrame, cb3: s.oursObject, ...maps, ...samplers
    }, { vertexBuffer: grid.buffer, vertexCount: grid.count });
    return compare(a, b);
}

const AURA = { AuraSize: [ 3 ], AuraColor: [ 0.6, 0.3, 0.8, 0.4 ], AuraTextureUV: [ 0.05, -0.1 ], BlurMaskUV: [ -0.07, 0.03 ] };

test("auraavatar: the same states; the pushed-out skin's colour and alpha, and the pixels it discards, as shipped; AuraSize, AuraColor and the offsets reach both sides", { skip }, async () =>
{
    measured.push([ "auraavatar states", 0, effects.auraavatar.states ]);
    assertStates("auraavatar");
    const r = await drawAura("auraavatar", AURA);
    const thin = await drawAura("auraavatar", { ...AURA, AuraSize: [ 0.5 ], AuraColor: [ 0.6, 0.3, 0.8, 0 ] });
    measured.push([ "auraavatar", 0, r ], [ "auraavatar, thin and no colour alpha", 0, thin ]);
    // The fade is above 0 only within 0.5 of ( 0, 1.3, 0 ) in the bind pose, and the grid reaches y = 1: about 60 pixels.
    assertMatch("auraavatar", r, 50);
    assertMatch("auraavatar, thin", thin, 50);
    const controls = [
        [ "AuraSize", await drawAura("auraavatar", AURA, { ours: { AuraSize: [ 6 ] } }) ],
        [ "AuraColor", await drawAura("auraavatar", AURA, { ours: { AuraColor: [ 0.6, 0.3, 0.8, 0.8 ] } }) ],
        [ "BlurMaskUV", await drawAura("auraavatar", AURA, { ours: { BlurMaskUV: [ 0.2, 0.03 ] } }) ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        measured.push([ `auraavatar control ${controls[i][0]}`, 0, controls[i][1] ]);
        assert.ok(controls[i][1].over > 40 || controls[i][1].covOnlyOne > 5, controls[i][0]);
    }
});

const AURA2 = { AuraSize: [ 3 ], AuraColor: [ 0.6, 0.3, 0.8, 0.9 ], AuraDensity: [ 2.5 ], FresnelExp: [ 1.7 ], AuraTextureUV: [ 0.05, -0.1 ], BlurMaskUV: [ -0.07, 0.03 ] };

test("auraavatar2: the same states; the colour, alpha and discard as shipped, both maps wrapping; AuraDensity, FresnelExp and AuraSize reach both sides", { skip }, async () =>
{
    measured.push([ "auraavatar2 states", 0, effects.auraavatar2.states ]);
    assertStates("auraavatar2");
    const wrap = (await getDevice()).createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: "repeat", addressModeV: "repeat" });
    const r = await drawAura("auraavatar2", AURA2, { sampler: wrap });
    measured.push([ "auraavatar2", 0, r ]);
    assertMatch("auraavatar2", r);
    const controls = [
        [ "AuraDensity", await drawAura("auraavatar2", AURA2, { ours: { AuraDensity: [ 3 ] }, sampler: wrap }) ],
        [ "FresnelExp", await drawAura("auraavatar2", AURA2, { ours: { FresnelExp: [ 3 ] }, sampler: wrap }) ],
        [ "AuraSize", await drawAura("auraavatar2", AURA2, { ours: { AuraSize: [ 6 ] }, sampler: wrap }) ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        measured.push([ `auraavatar2 control ${controls[i][0]}`, 0, controls[i][1] ]);
        assert.ok(controls[i][1].over > 100 || controls[i][1].covOnlyOne > 20, controls[i][0]);
    }
});

test("materialcollapsed: the same states; each triangle's material index picks the same cut-mask influence and library IDs on both sides", { skip }, async () =>
{
    measured.push([ "materialcollapsed states", 0, effects.materialcollapsed.states ]);
    assertStates("materialcollapsed");
    const { shipped, ours } = effects.materialcollapsed;
    const grid = await materialGrid();
    const s = sceneBuffers();
    const array = k => { const out = []; for (let i = 0; i < 32; i++) out.push(k + i * 0.37, 7 * k + i, 0, 0); return out; };
    const material = { TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ], ArrayOfCutMaskInfluence: array(0.05), ArrayOfMaterialLibraryID: array(3), ArrayOfMaterial2LibraryID: array(11) };
    const shippedLayout = grid.layout(8);
    const oursLayout = grid.layout(oursLocation(ours.vertex, "material"));
    const run = async oursMaterial =>
    {
        const a = await draw(await gridPipeline(shipped, shippedLayout), { "vertex:cb0": constantsOf(shipped.vertexConstants, shipped.vertex, material), "pixel:cb0": uniformBuffer(localConstants(shipped, shipped.pixel, material)), cb1: s.shippedFrame, cb3: s.shippedSkinned }, { vertexBuffer: grid.buffer, vertexCount: grid.count });
        const b = await draw(await gridPipeline(ours, oursLayout), { "vertex:cb0": constantsOf(ours.vertexConstants, ours.vertex, oursMaterial), "pixel:cb0": uniformBuffer(localConstants(ours, ours.pixel, oursMaterial)), cb1: s.oursFrame, cb3: s.oursObject }, { vertexBuffer: grid.buffer, vertexCount: grid.count });
        return { r: compare(a, b), b };
    };
    const { r, b } = await run(material);
    const indices = new Set();
    for (let p = 0; p < W * H; p++) if (b[0][p * 4] !== SENTINEL) indices.add(b[0][p * 4 + 1]);
    measured.push([ "materialcollapsed", 0, { ...r, distinct: indices.size } ]);
    assertMatch("materialcollapsed", r);
    assert.ok(indices.size >= 16, `${indices.size} materials drawn`);
    const control = (await run({ ...material, ArrayOfMaterialLibraryID: array(4) })).r;
    measured.push([ "materialcollapsed control", 0, control ]);
    assert.ok(control.over > 100, `control: ${control.over}`);
});

test("report the measured differences", { skip }, () =>
{
    for (let i = 0; i < measured.length; i++)
    {
        const [ name, seed, r ] = measured[i];
        console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
    }
});
