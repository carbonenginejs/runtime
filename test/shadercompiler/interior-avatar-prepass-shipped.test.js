// The interior light pre-pass entries (custom/interior/lightprepass.fx, lightprepassdouble.fx, lightprepassdecal.fx,
// skinnedavatar_prepass.fx, skinnedavatarbrdf_prepass.fx and skinnedavatarbrdfdouble_prepass.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/ .sm_depth containers of the same names, translated to WGSL by the
// format reader, on Dawn through support/skinSpaceDawn.js.
//
// These are interior passes: both sides read the interior per-frame data (Tr2PerFrame.fxh: PerFrameVS in cb1,
// PerFramePS in cb2) and Carbon's InteriorSkinnedObjectDataVS (cb3), not the space data. Each buffer is packed here
// from the struct declarations in those headers, by HLSL's packing rules, and filled by member name; the one buffer is
// bound to both sides, so both read the same inputs. The packer is checked against the register comments of the
// generated Tr2PerFrame.fxh. The material constants are set by name through each side's reflection, the shipped
// textures and samplers bound by the names the shipped reflection gives their registers, and every sampler takes the
// shipped sampler's address modes, nearest filtered on both sides.
//
// Each case draws the skinned grid (makeGrid) through the shipped Main vertex and pixel stages and through ours, and
// compares the colour channel for channel over the pixels both keep, with the fragment position's depth alongside: the
// skinning, the clip position the screen coordinate comes from, the varyings, the samples, the discard and the output.
// - lightprepass: the world normal at 0 to 1 and MaterialLibraryID / 31; cullDirection 1 and -1; two IDs.
// - lightprepassdouble: Material2LibraryID where the normal map's alpha is 0.5 or more, both IDs drawn.
// - lightprepassdecal: the discard below 0.5, CutMaskInfluence 0, 0.4, 1 and 1.6 (the saturate branch).
// - skinnedavatar_prepass: the scene ambient, the interior sun and the accumulated light at the screen coordinate
//   through two viewports, the reflection cube, the fog on and off, two suns, cullDirection 1 and -1.
// - skinnedavatarbrdf_prepass and skinnedavatarbrdfdouble_prepass: the accumulated light, the Fresnel table at the
//   library row, the cut mask by CutMaskInfluence 0, 0.4, 1 and 1.5, the fog, two viewports; the double's blend.
// - The Main pass states of each, ours against the shipped, by name.
// - Negative controls change one input of ours and must differ.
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
    draw, pipeline, uniformBuffer, makeGrid, GRID_LAYOUT, sceneRegisters
} from "./support/skinSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const ROOT = "res:/graphics/effect.dx11/managed/interior/avatar/";
const NAMES = [ "lightprepass", "lightprepassdouble", "lightprepassdecal", "skinnedavatar_prepass", "skinnedavatarbrdf_prepass", "skinnedavatarbrdfdouble_prepass" ];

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
const { skip } = await setup({ shipped: `${ROOT}skinnedavatartattoobrdf.sm_depth`, path: "/custom/interior/interior-avatar-prepass-device-tap.fx", source: TATTOO_SOURCE, tapShipped: pixel => pixel, lit: "Main", material: {}, shippedTextures: [], makeMaps: () => ({ maps: {}, nanNormal: [] }) });
const measured = [];

// ---------------------------------------------------------------- the interior constant buffers, packed from their declarations
const FRAME_HEADER = "/custom/cbuffers/Tr2PerFrame.fxh";
const OBJECT_HEADER = "/carbon/include/Carbon/InteriorScene/PerObjectData.fxh";

/**
 * The structs a header declares, each a list of members, with its #define'd array sizes resolved.
 *
 * @param {string} path The header's library path.
 * @returns {Object<string, { rowMajor: boolean, type: string, name: string, count: number }[]>} The structs by name.
 */
function structsOf(path)
{
    const text = readLibraryFile(path).replace(/\/\/[^\n]*/gu, "");
    const defines = {};
    for (const m of text.matchAll(/#define\s+(\w+)\s+(\d+)/gu)) defines[m[1]] = +m[2];
    const structs = {};
    for (const m of text.matchAll(/struct\s+(\w+)\s*\{([^}]*)\}/gu))
    {
        const members = [];
        const lines = m[2].split(";");
        for (let i = 0; i < lines.length; i++)
        {
            const member = /^\s*(column_major\s+|row_major\s+)?(\w+)\s+(\w+)\s*(?:\[\s*(\w+)\s*\])?\s*$/u.exec(lines[i]);
            if (member) members.push({ rowMajor: member[1] !== undefined && member[1].trim() === "row_major", type: member[2], name: member[3], count: member[4] === undefined ? 0 : defines[member[4]] === undefined ? +member[4] : defines[member[4]] });
        }
        structs[m[1]] = members;
    }
    return structs;
}

/**
 * Packs members by HLSL's constant-buffer rules: a vector does not cross a register; an array element, a matrix and
 * a struct start a register; a matrix takes a register per column (column_major, the default) or per row.
 *
 * @param {object} structs The structs, for nested ones.
 * @param {object[]} members The members.
 * @param {string} prefix The name prefix, "lights[2]." for a nested struct.
 * @param {number} start The first float.
 * @param {Object<string, { offset: number, int: boolean }>} fields Filled with each member's first float and lane type.
 * @returns {number} The float after the last member.
 */
function pack(structs, members, prefix, start, fields)
{
    let o = start;
    for (let i = 0; i < members.length; i++)
    {
        const m = members[i];
        const count = m.count || 1;
        for (let e = 0; e < count; e++)
        {
            const name = prefix + (m.count ? `${m.name}[${e}]` : m.name);
            const matrix = /^(float|int)(\d)x(\d)$/u.exec(m.type);
            if (m.count || matrix || structs[m.type]) o = Math.ceil(o / 4) * 4;
            if (structs[m.type])
            {
                o = Math.ceil(pack(structs, structs[m.type], `${name}.`, o, fields) / 4) * 4;
                continue;
            }
            if (matrix)
            {
                fields[name] = { offset: o, int: false };
                o += 4 * (m.rowMajor ? +matrix[2] : +matrix[3]);
                continue;
            }
            const vector = /^(float|int|uint)(\d?)$/u.exec(m.type);
            const lanes = vector[2] ? +vector[2] : 1;
            if ((o % 4) + lanes > 4) o = Math.ceil(o / 4) * 4;
            fields[name] = { offset: o, int: vector[1] !== "float" };
            o += lanes;
        }
    }
    return o;
}

/**
 * A struct's packed layout.
 *
 * @param {string} path The header.
 * @param {string} name The struct.
 * @returns {{ fields: Object<string, { offset: number, int: boolean }>, registers: number }} Each member's first float,
 *   and the registers.
 */
function layoutOf(path, name)
{
    const structs = structsOf(path);
    const fields = {};
    const end = pack(structs, structs[name], "", 0, fields);
    return { fields, registers: Math.ceil(end / 4) };
}

const FRAME_VS = layoutOf(FRAME_HEADER, "Tr2PerFrameVSData");
const FRAME_PS = layoutOf(FRAME_HEADER, "Tr2PerFramePSData");
const OBJECT_VS = layoutOf(OBJECT_HEADER, "InteriorSkinnedObjectDataVS");

/**
 * A constant buffer of a layout, its members set by name: a matrix as its registers' rows.
 *
 * @param {{ fields: object, registers: number }} layout The layout.
 * @param {Object<string, number[]|number[][]>} values The members.
 * @returns {GPUBuffer} The buffer.
 */
function constantBuffer(layout, values)
{
    const data = new Float32Array(layout.registers * 4);
    const ints = new Int32Array(data.buffer);
    const names = Object.keys(values);
    for (let i = 0; i < names.length; i++)
    {
        const field = layout.fields[names[i]];
        assert.ok(field, `no member ${names[i]}`);
        const flat = values[names[i]].flat();
        if (field.int) ints.set(flat, field.offset);
        else data.set(flat.map(Math.fround), field.offset);
    }
    return uniformBuffer(data);
}

// ---------------------------------------------------------------- the scene
const scene = sceneRegisters();
const normalize3 = v => v.map(x => x / Math.hypot(v[0], v[1], v[2]));

// The joints' rows by member, from the harness's registers.
const JOINTS = {};
for (const [ r, row ] of Object.entries(scene.joints))
{
    const name = `JointMat[${Math.floor(+r / 3)}]`;
    if (JOINTS[name] === undefined) JOINTS[name] = [];
    JOINTS[name][+r % 3] = row;
}

// Matrices nothing here reads, set so no register is left 0.
const SPARE = [ [ 0.9, 0.1, -0.2, 0.3 ], [ -0.1, 1.1, 0.05, -0.4 ], [ 0.2, -0.03, 0.8, 0.6 ], [ 0.01, 0.02, 0.03, 1 ] ];

// The interior frame: sun, ambient and fog colours, fog distances about the grid (1.6 to 3.5 from the eye), the
// shadow and radius values, and a viewport neither the whole target nor at its origin.
const FRAME = {
    sunDirWorld: [ ...normalize3([ 0.4, 0.8, 0.45 ]), 0 ],
    sceneFogColor: [ 0.25, 0.3, 0.45, 1 ],
    sceneAmbientColor: [ 0.21, 0.17, 0.12, 1 ],
    sunDiffuseColor: [ 1.2, 0.95, 0.7, 1 ],
    sunSpecularColor: [ 0.9, 0.8, 0.6, 1 ],
    maxFogAmount: [ 0.6 ],
    maxFogDistance: [ 3.4 ],
    minFogDistance: [ 1.9 ],
    cullDirection: [ 1 ],
    shScale: [ 0.7 ],
    shadowCount: [ 2 ],
    invShadowSize: [ 1 / 64 ],
    radius: [ 3.3 ],
    viewPort: [ 0.9, 0.85, 0.04, 0.07 ]
};

/**
 * The interior buffers for a frame: PerFrameVS (cb1), PerFramePS (cb2), PerObjectVS (cb3).
 *
 * @param {object} frame Members over FRAME.
 * @returns {{ cb1: GPUBuffer, cb2: GPUBuffer, cb3: GPUBuffer }} The buffers.
 */
function interiorBuffers(frame)
{
    const f = { ...FRAME, ...frame };
    return {
        cb1: constantBuffer(FRAME_VS, { ViewInverseTransposeMat: scene.inverseView, sunDirWorld: f.sunDirWorld, sceneFogColor: f.sceneFogColor, ViewProjectionMat: scene.viewProjection, ViewMat: SPARE, ProjectionMat: SPARE }),
        cb2: constantBuffer(FRAME_PS, { ViewInverseTransposeMat: scene.inverseView, ViewProjectionMat: scene.viewProjection, ViewProjInverse: SPARE, sceneAmbientColor: f.sceneAmbientColor, sceneFogColor: f.sceneFogColor, sunDirWorld: f.sunDirWorld, sunDiffuseColor: f.sunDiffuseColor, sunSpecularColor: f.sunSpecularColor, maxFogAmount: f.maxFogAmount, maxFogDistance: f.maxFogDistance, minFogDistance: f.minFogDistance, cullDirection: f.cullDirection, shScale: f.shScale, shadowCount: f.shadowCount, invShadowSize: f.invShadowSize, radius: f.radius, viewPort: f.viewPort }),
        cb3: constantBuffer(OBJECT_VS, { ...JOINTS, WorldMat: scene.world, WorldPos: [ scene.world[3][0], scene.world[3][1], scene.world[3][2] ] })
    };
}

// ---------------------------------------------------------------- both sides of each effect
const effects = {};
let gridPixels = 0;
if (!skip)
{
    const resources = await clientResources();
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const mainPass = analysis => analysis.effectDescription.techniques.find(t => t.name === "Main").passes[0];
    const statesOf = analysis =>
    {
        const out = {};
        const values = mainPass(analysis).renderStateValues;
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
        const analysis = readEffectAnalysis(bytes, { source: path });
        const pixel = mainPass(analysis).stageInputs.find(s => s.stageType === 1);
        effects[name] = {
            shipped: translateShipped(bytes, path).get("Main"),
            ours: compileOurs(`/custom/interior/interior-avatar-prepass-${name}.fx`, `#include "${name}.fx"\n`).get("Main"),
            textures: [ ...pixel.resources ].map(([ register, resource ]) => [ register, resource.name ]),
            samplers: [ ...pixel.samplers ].map(([ register, sampler ]) => [ register, sampler.name, sampler.sampler ]),
            states: { shipped: statesOf(analysis), ours: statesOf(readEffectAnalysis(compiled.bytes, { source: file })) }
        };
    }
}

// ---------------------------------------------------------------- drawing
/**
 * A pixel stage's WGSL with a second target holding the fragment position: its own position input where it reads
 * one, else one added.
 *
 * @param {string} pixel The pixel WGSL.
 * @returns {string} The WGSL, writing the fragment position to location 1.
 */
function withPosition(pixel)
{
    let code = pixel.replace(/struct FragmentOutput\s*\{/u, "struct FragmentOutput\n{\n    @location(1) cjsFragPosition: vec4<f32>,");
    const entry = /@fragment\s*fn main\(([^)]*)\)/u.exec(code);
    const own = /@builtin\(position\) (\w+)\s*:\s*vec4<f32>/u.exec(code);
    let position = "cjsPosition";
    if (own) position = `${/^\s*(\w+)\s*:/u.exec(entry[1])[1]}.${own[1]}`;
    else
    {
        const args = entry[1].trim();
        code = code.replace(entry[0], `@fragment\nfn main(${args.length ? `${args}, ` : ""}@builtin(position) cjsPosition: vec4<f32>)`);
    }
    // The entry point is the last function: its last return takes the position, through a copy, as the return can be
    // of the coverage discard's immutable output inside its block.
    const last = /\n([ \t]*)return (\w+);((?:\s*\})+\s*)$/u.exec(code);
    assert.ok(last, "the entry point's return");
    return code.slice(0, last.index) + `\n${last[1]}var cjsPositioned = ${last[2]};\n${last[1]}cjsPositioned.cjsFragPosition = ${position};\n${last[1]}return cjsPositioned;${last[3]}`;
}

// Each grid vertex input of ours, by name: its offset and format in makeGrid's vertex.
const GRID_ATTRIBUTES = { position: [ 0, "float32x3" ], blendWeights: [ 12, "float32x4" ], blendIndices: [ 28, "uint32x4" ], texCoord0: [ 44, "float32x2" ], normal: [ 52, "float32x3" ], tangent: [ 64, "float32x3" ], binormal: [ 76, "float32x3" ], texCoord1: [ 88, "float32x2" ] };

/**
 * The grid's vertex buffer layout for our vertex stage, each input at the location ours gives it.
 *
 * @param {string} vertex Our vertex WGSL.
 * @returns {object[]} The layout.
 */
function oursGridLayout(vertex)
{
    const inputs = /struct cjs__StageInData_p\d{4}\s*\{([^}]*)\}/u.exec(vertex)[1];
    const attributes = [];
    for (const m of inputs.matchAll(/@location\((\d+)\) cjs__(\w+?)_p\d{4} : /gu)) attributes.push({ shaderLocation: +m[1], offset: GRID_ATTRIBUTES[m[2]][0], format: GRID_ATTRIBUTES[m[2]][1] });
    return [ { arrayStride: 96, attributes } ];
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
        if (value) data.set(value.flat().map(Math.fround), stage.constants[i].offset / 4);
    }
    return uniformBuffer(data);
}

const samplerCache = new Map();

/**
 * A nearest sampler with a shipped sampler's address modes: wrap, mirror, or clamp for the rest.
 *
 * @param {{ addressU: number, addressV: number, addressW: number }} state The shipped sampler state.
 * @returns {Promise<GPUSampler>} The sampler.
 */
async function samplerOf(state)
{
    const mode = m => (m === 1 ? "repeat" : m === 2 ? "mirror-repeat" : "clamp-to-edge");
    const key = `${mode(state.addressU)} ${mode(state.addressV)} ${mode(state.addressW)}`;
    if (!samplerCache.has(key)) samplerCache.set(key, (await getDevice()).createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: mode(state.addressU), addressModeV: mode(state.addressV), addressModeW: mode(state.addressW) }));
    return samplerCache.get(key);
}

/**
 * Draws a case on the grid through both sides' Main stages.
 *
 * @param {string} name The effect.
 * @param {{ material?: object, ours?: object, frame?: object, oursFrame?: object, maps: Object<string, GPUTextureView> }} c
 *   The material and frame on both sides, our side's overrides of each, and the maps by name.
 * @returns {Promise<{ r: object, a: Float32Array[], b: Float32Array[] }>} The comparison and both sides' targets.
 */
async function drawCase(name, c)
{
    const effect = effects[name];
    const grid = makeGrid();
    if (effect.pipelines === undefined)
    {
        effect.pipelines = {
            shipped: await pipeline(effect.shipped.vertex, withPosition(effect.shipped.pixel), { buffers: GRID_LAYOUT, targets: 2 }),
            ours: await pipeline(effect.ours.vertex, withPosition(effect.ours.pixel), { buffers: oursGridLayout(effect.ours.vertex), targets: 2 })
        };
    }
    const material = c.material === undefined ? {} : c.material;
    const oursMaterial = { ...material, ...c.ours };
    const shippedBuffers = interiorBuffers(c.frame);
    const oursBuffers = c.oursFrame === undefined ? shippedBuffers : interiorBuffers({ ...c.frame, ...c.oursFrame });
    const shippedBound = { "vertex:cb0": constantsOf(effect.shipped.vertexConstants, effect.shipped.vertex, material), "pixel:cb0": constantsOf(effect.shipped, effect.shipped.pixel, material), ...shippedBuffers };
    const oursBound = { "vertex:cb0": constantsOf(effect.ours.vertexConstants, effect.ours.vertex, oursMaterial), "pixel:cb0": constantsOf(effect.ours, effect.ours.pixel, oursMaterial), ...oursBuffers, ...c.maps };
    for (let i = 0; i < effect.textures.length; i++)
    {
        const [ register, map ] = effect.textures[i];
        assert.ok(c.maps[map], `${name}: no ${map}`);
        shippedBound[`t${register}`] = c.maps[map];
    }
    for (const m of effect.ours.pixel.matchAll(/var (\w+) : texture_/gu)) assert.ok(c.maps[m[1]], `${name}: ours reads ${m[1]}`);
    for (let i = 0; i < effect.samplers.length; i++)
    {
        const [ register, sampler, state ] = effect.samplers[i];
        shippedBound[`s${register}`] = oursBound[sampler] = await samplerOf(state);
    }
    const geometry = { vertexBuffer: grid.buffer, vertexCount: grid.count };
    const a = await draw(effect.pipelines.shipped, shippedBound, geometry);
    const b = await draw(effect.pipelines.ours, oursBound, geometry);
    return { r: compare(a, b), a, b };
}

/**
 * Compares two draws' colour and depth over the pixels both keep.
 *
 * @param {Float32Array[]} a The shipped targets: colour and fragment position.
 * @param {Float32Array[]} b Ours.
 * @returns {{ kept: number, covOnlyOne: number, nonFinite: number, colour: number, depth: number, over: number }} The
 *   comparison: the largest colour and depth differences, the channels over 1e-5 relative plus 1e-6.
 */
function compare(a, b)
{
    const r = { kept: 0, covOnlyOne: 0, nonFinite: 0, colour: 0, depth: 0, over: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const keptA = a[1][p * 4] !== SENTINEL, keptB = b[1][p * 4] !== SENTINEL;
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
        r.depth = Math.max(r.depth, Math.abs(a[1][p * 4 + 2] - b[1][p * 4 + 2]));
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

// ---------------------------------------------------------------- the maps
/**
 * A w by h rgba32float map from a texel function.
 *
 * @param {(x: number, y: number) => number[]} fill The texel at a pixel.
 * @param {number} [w] The width.
 * @param {number} [h] The height.
 * @returns {GPUTextureView} The view.
 */
function rgba(fill, w = W, h = H)
{
    const data = new Float32Array(w * h * 4);
    for (let p = 0; p < w * h; p++) data.set(fill(p % w, Math.floor(p / w)), p * 4);
    return texture("rgba32float", w, h, data, 16);
}

/**
 * Every map the six read, of random texels: the normal map's xy over all of 0 to 1 (z clamped where xy passes length
 * 1) and its alpha either side of 0.5; the accumulated light up to 2 in rgb; the stored normal; a 4 by 4 reflection
 * cube; the Fresnel table 64 by 32, a row per library ID, read at each row's texel centre.
 *
 * @param {number} seed The hash seed.
 * @returns {Object<string, GPUTextureView>} The maps by name.
 */
function makeMaps(seed)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const cube = new Float32Array(4 * 4 * 6 * 4);
    for (let i = 0; i < cube.length; i++) cube[i] = hash(i, 7, seed + 40);
    return {
        NormalMap: rgba((x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), r(x, y, 4) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 5), 0.05 + 0.9 * r(x, y, 6), 0.05 + 0.9 * r(x, y, 7), r(x, y, 8) ]),
        SpecularMap: rgba((x, y) => [ r(x, y, 9), r(x, y, 10), r(x, y, 11), r(x, y, 12) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 13), 0, 0, 1 ]),
        LightAccumulationMap: rgba((x, y) => [ 2 * r(x, y, 14), 2 * r(x, y, 15), 2 * r(x, y, 16), r(x, y, 17) ]),
        LightPrePassMap: rgba((x, y) => [ r(x, y, 18), r(x, y, 19), r(x, y, 20), r(x, y, 21) ]),
        FresnelLookupMap: rgba((x, y) => [ r(x, y, 22), r(x, y, 23), r(x, y, 24), 1 ], 64, 32),
        ReflectionMap: texture("rgba32float", 4, 4, cube, 16, { layers: 6, dimension: "cube" })
    };
}

const TRANSFORM_UV = [ 0.1, -0.2, 1.3, 0.9 ];

// ---------------------------------------------------------------- tests
test("the packed interior buffers: Tr2PerFrame's members at the registers its generated header gives, InteriorSkinnedObjectDataVS 212 registers", { skip }, () =>
{
    const text = readLibraryFile(FRAME_HEADER);
    let checked = 0;
    for (const [ struct, layout ] of [ [ "Tr2PerFrameVSData", FRAME_VS ], [ "Tr2PerFramePSData", FRAME_PS ] ])
    {
        const body = new RegExp(`struct ${struct}\\s*\\{([^}]*)\\}`, "u").exec(text)[1];
        for (const m of body.matchAll(/(\w+);\s*\/\/ c(\d+)\.([xyzw])/gu))
        {
            assert.equal(layout.fields[m[1]].offset, +m[2] * 4 + "xyzw".indexOf(m[3]), `${struct}.${m[1]}`);
            checked++;
        }
    }
    assert.ok(checked > 20, `${checked} members checked`);
    assert.equal(OBJECT_VS.registers, 212);
    assert.equal(OBJECT_VS.fields.WorldMat.offset, 207 * 4);
});

test("the Main pass states of all six, ours against the shipped, by name", { skip }, () =>
{
    for (let i = 0; i < NAMES.length; i++)
    {
        const { shipped, ours } = effects[NAMES[i]].states;
        measured.push([ `${NAMES[i]} states`, 0, effects[NAMES[i]].states ]);
        assert.deepEqual(ours, shipped, NAMES[i]);
    }
});

test("lightprepass: the world normal at 0 to 1 and MaterialLibraryID / 31, at cullDirection 1 and -1 and two IDs, as shipped", { skip }, async () =>
{
    const results = [];
    for (const cull of [ 1, -1 ])
    {
        for (const id of [ 7, 19 ])
        {
            const { r } = await drawCase("lightprepass", { material: { TransformUV0: TRANSFORM_UV, MaterialLibraryID: [ id, 0, 0, 0 ] }, frame: { cullDirection: [ cull ] }, maps: makeMaps(101) });
            const label = `lightprepass, cull ${cull}, id ${id}`;
            results.push([ label, r ]);
            measured.push([ label, 101, r ]);
            gridPixels = r.kept;
        }
    }
    for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1]);
});

test("lightprepassdouble: Material2LibraryID where the normal map's alpha is 0.5 or more, both IDs drawn, at cullDirection 1 and -1", { skip }, async () =>
{
    const results = [];
    for (const cull of [ 1, -1 ])
    {
        const { r, b } = await drawCase("lightprepassdouble", { material: { TransformUV0: TRANSFORM_UV, MaterialLibraryID: [ 5, 0, 0, 0 ], Material2LibraryID: [ 23, 0, 0, 0 ] }, frame: { cullDirection: [ cull ] }, maps: makeMaps(202) });
        let first = 0, second = 0;
        for (let p = 0; p < W * H; p++)
        {
            if (b[1][p * 4] === SENTINEL) continue;
            if (Math.abs(b[0][p * 4 + 3] - 5 / 31) < 1e-5) first++;
            if (Math.abs(b[0][p * 4 + 3] - 23 / 31) < 1e-5) second++;
        }
        const label = `lightprepassdouble, cull ${cull}`;
        results.push([ label, r, first, second ]);
        measured.push([ label, 202, { ...r, first, second } ]);
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, r, first, second ] = results[i];
        assertMatch(label, r);
        assert.ok(first > 100 && second > 100, `${label}: ${first} and ${second} pixels of each ID`);
        assert.equal(first + second, r.kept, label);
    }
});

test("lightprepassdecal: the discard where the diffuse alpha with the cut mask is below 0.5, CutMaskInfluence 0, 0.4, 1 and 1.6, the same pixels kept and written", { skip }, async () =>
{
    const results = [];
    for (const influence of [ 0, 0.4, 1, 1.6 ])
    {
        const { r } = await drawCase("lightprepassdecal", { material: { TransformUV0: TRANSFORM_UV, MaterialLibraryID: [ 11, 0, 0, 0 ], CutMaskInfluence: [ influence ] }, maps: makeMaps(303) });
        const label = `lightprepassdecal, influence ${influence}`;
        results.push([ label, r ]);
        measured.push([ label, 303, r ]);
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, r ] = results[i];
        assertMatch(label, r, 100);
        if (gridPixels > 0) assert.ok(r.kept < gridPixels - 100, `${label}: ${r.kept} of ${gridPixels} kept`);
    }
});

const LEGACY = {
    TransformUV0: TRANSFORM_UV,
    MaterialAmbientFactor: [ 0.8 ],
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 0.85 ],
    MaterialSpecularCurve: [ 8, 40, 0.5, 0 ],
    MaterialSpecularFactors: [ 0.6, 0.4, 0, 0 ],
    MaterialSpecularModulation: [ 0.3 ],
    ReflectionMapTransform: [ [ 0.8, 0.1, -0.3, 0 ], [ -0.2, 0.9, 0.1, 0 ], [ 0.3, -0.1, 0.85, 0 ], [ 0.05, -0.02, 0.03, 1 ] ],
    ReflectionFactors: [ 0.2, 0.5, 0.1, 0.6 ],
    FresnelFactors: [ 2, 0.8, 0.6, 0 ]
};

// The frames the consumers draw: the base, the sun at a grazing angle, the fog off, another viewport, cull -1.
const CONSUMER_FRAMES = [
    [ "base", {} ],
    [ "grazing sun", { sunDirWorld: [ ...normalize3([ -0.7, 0.1, 0.7 ]), 0 ] } ],
    [ "no fog", { maxFogAmount: [ 0 ] } ],
    [ "full fog", { maxFogAmount: [ 1 ], minFogDistance: [ 2.4 ], maxFogDistance: [ 2.9 ] } ],
    [ "viewport", { viewPort: [ 0.6, 0.7, 0.3, 0.2 ] } ],
    [ "cull -1", { cullDirection: [ -1 ] } ]
];

test("skinnedavatar_prepass: the ambient, the interior sun's two lobes, the accumulated light at the screen coordinate, the reflection cube and the fog, through each frame, as shipped", { skip }, async () =>
{
    const results = [];
    for (let i = 0; i < CONSUMER_FRAMES.length; i++)
    {
        const [ label, frame ] = CONSUMER_FRAMES[i];
        const { r } = await drawCase("skinnedavatar_prepass", { material: LEGACY, frame, maps: makeMaps(404) });
        results.push([ `skinnedavatar_prepass, ${label}`, r ]);
        measured.push([ `skinnedavatar_prepass, ${label}`, 404, r ]);
    }
    for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1]);
});

const BRDF = {
    TransformUV0: TRANSFORM_UV,
    MaterialSpecularFactors: [ 0.7, 0.5, 0, 0 ],
    MaterialSpecularColor: [ 0.3, 0.6, 0.9, 1 ],
    MaterialLibraryID: [ 9, 0, 0, 0 ],
    Material2SpecularFactors: [ 0.2, 0.9, 0, 0 ],
    Material2SpecularColor: [ 0.8, 0.4, 0.2, 1 ],
    Material2LibraryID: [ 21, 0, 0, 0 ]
};

for (const name of [ "skinnedavatarbrdf_prepass", "skinnedavatarbrdfdouble_prepass" ])
{
    test(`${name}: the accumulated light by the Fresnel table at the library row, the cut mask by CutMaskInfluence 0, 0.4, 1 and 1.5, through each frame, as shipped`, { skip }, async () =>
    {
        const results = [];
        for (const influence of [ 0, 0.4, 1, 1.5 ])
        {
            const { r } = await drawCase(name, { material: { ...BRDF, CutMaskInfluence: [ influence ] }, maps: makeMaps(505) });
            results.push([ `${name}, influence ${influence}`, r ]);
            measured.push([ `${name}, influence ${influence}`, 505, r ]);
        }
        for (let i = 1; i < CONSUMER_FRAMES.length; i++)
        {
            const [ label, frame ] = CONSUMER_FRAMES[i];
            const { r } = await drawCase(name, { material: { ...BRDF, CutMaskInfluence: [ 0.4 ] }, frame, maps: makeMaps(505) });
            results.push([ `${name}, ${label}`, r ]);
            measured.push([ `${name}, ${label}`, 505, r ]);
        }
        for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1]);
    });
}

test("negative controls: our cullDirection, library ID, viewport, fog, second material's ID or reflection factors changed differ from the shipped stage", { skip }, async () =>
{
    const writer = { material: { TransformUV0: TRANSFORM_UV, MaterialLibraryID: [ 7, 0, 0, 0 ] }, maps: makeMaps(606) };
    const brdf = { material: { ...BRDF, CutMaskInfluence: [ 0.4 ] }, maps: makeMaps(606) };
    const controls = [
        [ "cullDirection", await drawCase("lightprepass", { ...writer, oursFrame: { cullDirection: [ -1 ] } }) ],
        [ "library ID", await drawCase("lightprepass", { ...writer, ours: { MaterialLibraryID: [ 8, 0, 0, 0 ] } }) ],
        [ "viewport", await drawCase("skinnedavatar_prepass", { material: LEGACY, maps: makeMaps(606), oursFrame: { viewPort: [ 0.9, 0.85, 0.2, 0.07 ] } }) ],
        [ "reflection factors", await drawCase("skinnedavatar_prepass", { material: LEGACY, maps: makeMaps(606), ours: { ReflectionFactors: [ 0.4, 0.5, 0.1, 0.6 ] } }) ],
        [ "fog", await drawCase("skinnedavatarbrdf_prepass", { ...brdf, oursFrame: { maxFogAmount: [ 0.3 ] } }) ],
        [ "second ID", await drawCase("skinnedavatarbrdfdouble_prepass", { ...brdf, ours: { Material2LibraryID: [ 3, 0, 0, 0 ] } }) ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, { r } ] = controls[i];
        measured.push([ `control ${name}`, 606, r ]);
        assert.ok(r.over > 100 || r.covOnlyOne > 20, `${name}: ${r.over} channels over, ${r.covOnlyOne} pixels kept on one side`);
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
