// The interior shadow pass entries (custom/interior/shadow.fx, shadowalphatest.fx, shadowfilter.fx, shadowfilterlow.fx
// and portraitspotlightshadow.fx) against the shipped .sm_depth containers of the same names, the casters under
// res:/graphics/effect.dx11/managed/interior/avatar/ and the filters under .../managed/interior/shadows/, translated to
// WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// These are interior passes. The two variance casters read Carbon's InteriorSceneDataVS (cb1) and the shadow pass's
// Tr2PerFrameShadow.fxh (cb2, lightRadius); the portrait spotlight caster reads the interior per-frame data
// (Tr2PerFrame.fxh: PerFrameVS in cb1, PerFramePS in cb2, radius); the three read Carbon's InteriorSkinnedObjectDataVS
// (cb3). Each buffer is packed here from the struct declarations in those headers, by HLSL's packing rules, and filled
// by member name; the one buffer is bound to both sides, so both read the same inputs. The material constants are set
// by name through each side's reflection, the shipped textures and samplers bound by the names the shipped reflection
// gives their registers, and every sampler takes the shipped sampler's address modes, nearest filtered on both sides.
//
// Each case draws through the shipped Main vertex and pixel stages and through ours, and compares the colour channel
// for channel over the pixels both keep, with the fragment position's depth alongside.
// - shadow: the skinned grid; sunDirWorld.x 0 (the distance to the eye over lightRadius) and not 0 (the clip position),
//   lightRadius below 0 (its z) and above 0, the variance from the screen-space change of the passed w, DiffuseMap's
//   alpha at ( 0, 0 ).
// - shadowalphatest: the same four, and the discard below 0.77 of the diffuse alpha times MaterialDiffuseColor's with
//   the cut mask by CutMaskInfluence 0, 0.4, 1 and 1.5.
// - shadowfilter: a quad in clip space; five weighted taps along ShadowFilterTexelSize, clamped to
//   ShadowFilterTextureArea, the whole map and a part; the shipped weights are ours by default.
// - shadowfilterlow: three unclamped taps averaged, two texel sizes.
// - portraitspotlightshadow: the skins' vertex stage; the distance to the eye over radius less 0.015 with its bias,
//   two radii; the discard below 0.753 of the cut mask by CutMaskInfluence 0, 0.4, 1 and 1.5.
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
const SHADOWS = "res:/graphics/effect.dx11/managed/interior/shadows/";
const NAMES = [ "shadow", "shadowalphatest", "shadowfilter", "shadowfilterlow", "portraitspotlightshadow" ];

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
const { skip } = await setup({ shipped: `${ROOT}skinnedavatartattoobrdf.sm_depth`, path: "/custom/interior/interior-avatar-shadowpasses-device-tap.fx", source: TATTOO_SOURCE, tapShipped: pixel => pixel, lit: "Main", material: {}, shippedTextures: [], makeMaps: () => ({ maps: {}, nanNormal: [] }) });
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

const SCENE_HEADER = "/carbon/include/Carbon/InteriorScene/PerSceneData.fxh";
const SHADOW_HEADER = "/custom/cbuffers/Tr2PerFrameShadow.fxh";
const SCENE_VS = layoutOf(SCENE_HEADER, "InteriorSceneDataVS");
const SHADOW_PS = layoutOf(SHADOW_HEADER, "Tr2PerFrameShadowPSData");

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

// The frame: for the casters, the pass's sunDirWorld (x 0 for a light measured by distance) and lightRadius; for the
// portrait caster, the interior frame with its radius.
const FRAME = {
    sunDirWorld: [ ...normalize3([ 0.4, 0.8, 0.45 ]), 0 ],
    sceneFogColor: [ 0.25, 0.3, 0.45, 1 ],
    lightRadius: [ 3.5 ],
    zFar: [ 40 ],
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
    radius: [ 3.2 ],
    viewPort: [ 0.9, 0.85, 0.04, 0.07 ]
};

/**
 * The interior buffers: for the variance casters (shadow) InteriorSceneDataVS in cb1 and Tr2PerFrameShadow in cb2,
 * else Tr2PerFrame's PerFrameVS and PerFramePS; InteriorSkinnedObjectDataVS in cb3.
 *
 * @param {{ shadow?: boolean, frame?: object, world?: number[][] }} [c] Which frame, members over FRAME, and the world
 *   transform's rows.
 * @returns {{ cb1: GPUBuffer, cb2: GPUBuffer, cb3: GPUBuffer }} The buffers.
 */
function interiorBuffers(c = {})
{
    const f = { ...FRAME, ...c.frame };
    const world = c.world === undefined ? scene.world : c.world;
    const vs = { ViewInverseTransposeMat: scene.inverseView, sunDirWorld: f.sunDirWorld, sceneFogColor: f.sceneFogColor, ViewProjectionMat: scene.viewProjection, ViewMat: SPARE, ProjectionMat: SPARE };
    return {
        cb1: constantBuffer(c.shadow ? SCENE_VS : FRAME_VS, vs),
        cb2: c.shadow
            ? constantBuffer(SHADOW_PS, { lightRadius: f.lightRadius, zFar: f.zFar, unused2: [ 0.3 ], unused3: [ 0.7 ] })
            : constantBuffer(FRAME_PS, { ViewInverseTransposeMat: scene.inverseView, ViewProjectionMat: scene.viewProjection, ViewProjInverse: SPARE, sceneAmbientColor: f.sceneAmbientColor, sceneFogColor: f.sceneFogColor, sunDirWorld: f.sunDirWorld, sunDiffuseColor: f.sunDiffuseColor, sunSpecularColor: f.sunSpecularColor, maxFogAmount: f.maxFogAmount, maxFogDistance: f.maxFogDistance, minFogDistance: f.minFogDistance, cullDirection: f.cullDirection, shScale: f.shScale, shadowCount: f.shadowCount, invShadowSize: f.invShadowSize, radius: f.radius, viewPort: f.viewPort }),
        cb3: constantBuffer(OBJECT_VS, { ...JOINTS, WorldMat: world, WorldPos: [ world[3][0], world[3][1], world[3][2] ] })
    };
}

// ---------------------------------------------------------------- both sides of each effect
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
        const path = `${name.startsWith("shadowfilter") ? SHADOWS : ROOT}${name}.sm_depth`;
        const bytes = await resources.Read(path);
        const file = `/custom/interior/${name}.fx`;
        const compiled = CompileEffectFile(file, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
        const analysis = readEffectAnalysis(bytes, { source: path });
        const pixel = mainPass(analysis).stageInputs.find(s => s.stageType === 1);
        effects[name] = {
            shipped: translateShipped(bytes, path).get("Main"),
            ours: compileOurs(`/custom/interior/interior-avatar-shadowpasses-${name}.fx`, `#include "${name}.fx"\n`).get("Main"),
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
 * A quad covering clip space, six vertices of a float4 position (z 0.25) and a float2 texture coordinate, 0 to 1 from
 * the top left: each pixel's coordinate is its centre's.
 *
 * @returns {Promise<{ vertexBuffer: GPUBuffer, vertexCount: number }>} The geometry.
 */
async function makeQuad()
{
    const corners = [ [ -1, -1 ], [ 1, -1 ], [ 1, 1 ], [ -1, -1 ], [ 1, 1 ], [ -1, 1 ] ];
    const data = new Float32Array(corners.length * 6);
    for (let k = 0; k < corners.length; k++) data.set([ corners[k][0], corners[k][1], 0.25, 1, (corners[k][0] + 1) / 2, (1 - corners[k][1]) / 2 ], k * 6);
    const device = await getDevice();
    const vertexBuffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(vertexBuffer, 0, data);
    return { vertexBuffer, vertexCount: corners.length };
}

/** The quad's vertex buffer layout, both sides taking the position at 0 and the coordinate at 1. */
const QUAD_LAYOUT = [ { arrayStride: 24, attributes: [ { shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x2" } ] } ];

/**
 * Draws a case through both sides' Main stages, on the skinned grid or the quad.
 *
 * @param {string} name The effect.
 * @param {{ quad?: boolean, material?: object, ours?: object, scene?: object, oursScene?: object,
 *   maps: Object<string, GPUTextureView> }} c Whether it draws the quad; the material and the interiorBuffers inputs on
 *   both sides, our side's overrides of each; and the maps by name.
 * @returns {Promise<{ r: object, a: Float32Array[], b: Float32Array[] }>} The comparison and both sides' targets.
 */
async function drawCase(name, c)
{
    const effect = effects[name];
    if (effect.pipelines === undefined)
    {
        effect.pipelines = {
            shipped: await pipeline(effect.shipped.vertex, withPosition(effect.shipped.pixel), { buffers: c.quad ? QUAD_LAYOUT : GRID_LAYOUT, targets: 2 }),
            ours: await pipeline(effect.ours.vertex, withPosition(effect.ours.pixel), { buffers: c.quad ? QUAD_LAYOUT : oursGridLayout(effect.ours.vertex), targets: 2 })
        };
    }
    const material = c.material === undefined ? {} : c.material;
    const oursMaterial = { ...material, ...c.ours };
    const shippedBuffers = interiorBuffers(c.scene);
    const oursBuffers = c.oursScene === undefined ? shippedBuffers : interiorBuffers({ ...c.scene, ...c.oursScene });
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
    let geometry;
    if (c.quad) geometry = await makeQuad();
    else
    {
        const grid = makeGrid();
        geometry = { vertexBuffer: grid.buffer, vertexCount: grid.count };
    }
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
 * The maps, of random texels: DiffuseMap with its alpha, CutMaskMap's red, and the filters' BlitSource. For the alpha
 * test's 0.77, the alpha and the cut mask can lean toward 1 (from 0.6 and 0.5), so every influence keeps some pixels.
 *
 * @param {number} seed The hash seed.
 * @param {boolean} [high] Whether the alpha and the cut mask lean toward 1.
 * @returns {Object<string, GPUTextureView>} The maps by name.
 */
function makeMaps(seed, high = false)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    return {
        DiffuseMap: rgba((x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), high ? 0.6 + 0.4 * r(x, y, 4) : r(x, y, 4) ]),
        CutMaskMap: rgba((x, y) => [ high ? 0.5 + 0.5 * r(x, y, 5) : r(x, y, 5), 0, 0, 1 ]),
        BlitSource: rgba((x, y) => [ r(x, y, 6), r(x, y, 7), r(x, y, 8), r(x, y, 9) ])
    };
}

const TRANSFORM_UV = [ 0.1, -0.2, 1.3, 0.9 ];

// The casters' four frames: sunDirWorld.x 0 (a light measured by distance) or not, lightRadius below 0 or above.
const CASTER_FRAMES = [
    [ "distance, radius 3.5", { sunDirWorld: [ 0, 0.8, 0.6, 0 ], lightRadius: [ 3.5 ] } ],
    [ "distance, radius -1", { sunDirWorld: [ 0, 0.8, 0.6, 0 ], lightRadius: [ -1 ] } ],
    [ "clip, radius 3.5", { sunDirWorld: [ 0.6, 0.64, 0.48, 0 ], lightRadius: [ 3.5 ] } ],
    [ "clip, radius -1", { sunDirWorld: [ 0.6, 0.64, 0.48, 0 ], lightRadius: [ -1 ] } ]
];

let gridPixels = 0;

/**
 * The default bytes of one of a stage's constants, as floats.
 *
 * @param {{ constants: object[], defaults: Uint8Array }} stage The stage.
 * @param {string} name The constant.
 * @param {number} bytes How many bytes.
 * @returns {number[]} The floats.
 */
function defaultsOf(stage, name, bytes)
{
    const constant = stage.constants.find(k => k.name === name);
    return Array.from(new Float32Array(new Uint8Array(stage.defaults.subarray(constant.offset, constant.offset + bytes)).buffer));
}

// ---------------------------------------------------------------- tests
test("the Main pass states of all five, ours against the shipped, by name", { skip }, () =>
{
    for (let i = 0; i < NAMES.length; i++)
    {
        const { shipped, ours } = effects[NAMES[i]].states;
        measured.push([ `${NAMES[i]} states`, 0, effects[NAMES[i]].states ]);
        assert.deepEqual(ours, shipped, NAMES[i]);
    }
});

test("shadow: the depth and its square plus the variance, sunDirWorld.x 0 and not, lightRadius below 0 and above, DiffuseMap's alpha at ( 0, 0 ), as shipped", { skip }, async () =>
{
    const results = [];
    for (let i = 0; i < CASTER_FRAMES.length; i++)
    {
        const [ label, frame ] = CASTER_FRAMES[i];
        const { r } = await drawCase("shadow", { scene: { shadow: true, frame }, maps: makeMaps(101) });
        results.push([ `shadow, ${label}`, r ]);
        measured.push([ `shadow, ${label}`, 101, r ]);
        gridPixels = r.kept;
    }
    for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1]);
});

test("shadowalphatest: the four frames, and the discard below 0.77 of the diffuse alpha by MaterialDiffuseColor's with the cut mask, CutMaskInfluence 0, 0.4, 1 and 1.5", { skip }, async () =>
{
    const material = { TransformUV0: TRANSFORM_UV, MaterialDiffuseColor: [ 0.5, 0.5, 0.5, 0.95 ] };
    const results = [];
    for (let i = 0; i < CASTER_FRAMES.length; i++)
    {
        const [ label, frame ] = CASTER_FRAMES[i];
        const { r } = await drawCase("shadowalphatest", { scene: { shadow: true, frame }, material: { ...material, CutMaskInfluence: [ 0.4 ] }, maps: makeMaps(202, true) });
        results.push([ `shadowalphatest, ${label}`, r ]);
        measured.push([ `shadowalphatest, ${label}`, 202, r ]);
    }
    for (const influence of [ 0, 1, 1.5 ])
    {
        const { r } = await drawCase("shadowalphatest", { scene: { shadow: true, frame: CASTER_FRAMES[0][1] }, material: { ...material, CutMaskInfluence: [ influence ] }, maps: makeMaps(202, true) });
        results.push([ `shadowalphatest, influence ${influence}`, r ]);
        measured.push([ `shadowalphatest, influence ${influence}`, 202, r ]);
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, r ] = results[i];
        assertMatch(label, r, 100);
        if (gridPixels > 0) assert.ok(r.kept < gridPixels - 100, `${label}: ${r.kept} of ${gridPixels} kept`);
    }
});

test("shadowfilter: the shipped weights are ours by default; five weighted taps along two texel sizes, clamped to the whole map and to a part of it, as shipped", { skip }, async () =>
{
    const { shipped, ours } = effects.shadowfilter;
    assert.deepEqual(defaultsOf(ours, "g_blurWeights", 4 * 16 - 12), defaultsOf(shipped, "g_blurWeights", 4 * 16 - 12));
    assert.deepEqual(defaultsOf(ours, "ShadowFilterTextureArea", 16), defaultsOf(shipped, "ShadowFilterTextureArea", 16));
    const results = [];
    for (const texel of [ [ 1.3 / 64, 0.7 / 48, 0, 0 ], [ 0.6 / 64, 2.2 / 48, 0, 0 ] ])
    {
        for (const area of [ [ 0, 0, 1, 1 ], [ 0.1, 0.15, 0.85, 0.9 ] ])
        {
            const { r } = await drawCase("shadowfilter", { quad: true, material: { ShadowFilterTexelSize: texel, ShadowFilterTextureArea: area }, maps: makeMaps(303) });
            const label = `shadowfilter, texel ${texel[0].toFixed(4)} ${texel[1].toFixed(4)}, area ${area.join(" ")}`;
            results.push([ label, r ]);
            measured.push([ label, 303, r ]);
        }
    }
    for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1], W * H);
});

test("shadowfilterlow: three unclamped taps averaged, along two texel sizes, as shipped", { skip }, async () =>
{
    const results = [];
    for (const texel of [ [ 1.3 / 64, 0.7 / 48, 0, 0 ], [ 0.6 / 64, 2.2 / 48, 0, 0 ] ])
    {
        const { r } = await drawCase("shadowfilterlow", { quad: true, material: { ShadowFilterTexelSize: texel }, maps: makeMaps(404) });
        const label = `shadowfilterlow, texel ${texel[0].toFixed(4)} ${texel[1].toFixed(4)}`;
        results.push([ label, r ]);
        measured.push([ label, 404, r ]);
    }
    for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1], W * H);
});

test("portraitspotlightshadow: the distance to the eye over radius less 0.015 with its bias, two radii; the discard below 0.753 of the cut mask by CutMaskInfluence 0, 0.4, 1 and 1.5", { skip }, async () =>
{
    const results = [];
    for (const radius of [ 3.2, 1.1 ])
    {
        for (const influence of [ 0, 0.4, 1, 1.5 ])
        {
            const { r } = await drawCase("portraitspotlightshadow", { scene: { frame: { radius: [ radius ] } }, material: { TransformUV0: TRANSFORM_UV, CutMaskInfluence: [ influence ] }, maps: makeMaps(505) });
            const label = `portraitspotlightshadow, radius ${radius}, influence ${influence}`;
            results.push([ label, r, influence ]);
            measured.push([ label, 505, r ]);
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, r, influence ] = results[i];
        assertMatch(label, r, 100);
        if (gridPixels > 0 && influence === 0) assert.equal(r.kept, gridPixels, `${label}: every pixel kept`);
        if (gridPixels > 0 && influence > 0) assert.ok(r.kept < gridPixels - 100, `${label}: ${r.kept} of ${gridPixels} kept`);
    }
});

test("negative controls: our lightRadius, sunDirWorld.x, cut-mask influence, filter area, texel size or radius changed differ from the shipped stage", { skip }, async () =>
{
    const caster = { scene: { shadow: true, frame: CASTER_FRAMES[0][1] }, maps: makeMaps(606) };
    const alpha = { ...caster, maps: makeMaps(606, true), material: { TransformUV0: TRANSFORM_UV, MaterialDiffuseColor: [ 0.5, 0.5, 0.5, 0.95 ], CutMaskInfluence: [ 0.4 ] } };
    const controls = [
        [ "lightRadius", await drawCase("shadow", { ...caster, oursScene: { shadow: true, frame: { ...CASTER_FRAMES[0][1], lightRadius: [ 3 ] } } }) ],
        [ "sunDirWorld.x", await drawCase("shadow", { ...caster, oursScene: { shadow: true, frame: CASTER_FRAMES[2][1] } }) ],
        [ "cut-mask influence", await drawCase("shadowalphatest", { ...alpha, ours: { CutMaskInfluence: [ 0.6 ] } }) ],
        [ "filter area", await drawCase("shadowfilter", { quad: true, material: { ShadowFilterTexelSize: [ 1.3 / 64, 0.7 / 48, 0, 0 ] }, maps: makeMaps(606), ours: { ShadowFilterTextureArea: [ 0.1, 0.15, 0.85, 0.9 ] } }) ],
        [ "texel size", await drawCase("shadowfilterlow", { quad: true, material: { ShadowFilterTexelSize: [ 1.3 / 64, 0.7 / 48, 0, 0 ] }, maps: makeMaps(606), ours: { ShadowFilterTexelSize: [ 2.3 / 64, 0.7 / 48, 0, 0 ] } }) ],
        [ "radius", await drawCase("portraitspotlightshadow", { material: { TransformUV0: TRANSFORM_UV, CutMaskInfluence: [ 0.4 ] }, maps: makeMaps(606), oursScene: { frame: { radius: [ 3 ] } } }) ]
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
