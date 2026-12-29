// The interior light map bake entries (custom/interior/skinnedavatarbrdfstretchmap.fx, lightmapscatter.fx,
// skinnedavatarbrdflightmapunwrap_single.fx and skinnedavatarbrdflightmapunwrap_double.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/ .sm_depth containers of the same names, translated to WGSL by the
// format reader, on Dawn through support/skinSpaceDawn.js.
//
// These are interior passes: both sides read the interior per-frame data (Tr2PerFrame.fxh: PerFrameVS in cb1,
// PerFramePS in cb2), Carbon's InteriorSkinnedObjectDataVS (cb3) and, for the unwraps, Carbon's InteriorObjectDataPS
// (cb4: the interior lights and the first four's shadow view projections). Each buffer is packed here from the struct
// declarations in those headers, by HLSL's packing rules, and filled by member name; the one buffer is bound to both
// sides, so both read the same inputs. The material constants are set by name through each side's reflection, the
// shipped textures and samplers bound by the names the shipped reflection gives their registers, and every sampler
// takes the shipped sampler's address modes, nearest filtered on both sides.
//
// Each case draws through the shipped Main vertex and pixel stages and through ours, and compares the colour channel
// for channel over the pixels both keep, with the fragment position's depth alongside.
// - skinnedavatarbrdfstretchmap: the skinned grid placed at its first texture coordinate; the stretch from the screen-
//   space change of the skinned world position, through two world transforms.
// - lightmapscatter: a quad in clip space; 13 taps of Lightmap turned by Noisemap (wrapping) and scaled by Stretchmap and
//   SkinMap, with the shipped weights and samples and with others set on both sides; no stretch (every tap at the
//   centre). The shipped defaults of the weights and samples against ours.
// - skinnedavatarbrdflightmapunwrap_single and _double: the skinned grid at its first texture coordinate; the skins'
//   normal (wrinkles, cutout) at cullDirection 1 and -1, SkinMap by the ambient raised to 2.2, 2, 4 and 6 interior
//   lights (points and spot cones, the first four shadowed through their view projections, 25 taps turned by NoiseMap),
//   and the glow.
// - The Main pass states of each, ours against the shipped, by name.
// - Negative controls change one input of ours and must differ.
// The unwraps' normal maps keep the decoded xy inside length 1, away from the CE-284 normal (SkinSurface.fxh), whose
// NaN the shipped stage writes as D3D11's saturate does and a WebGPU backend need not.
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
const NAMES = [ "skinnedavatarbrdfstretchmap", "lightmapscatter", "skinnedavatarbrdflightmapunwrap_single", "skinnedavatarbrdflightmapunwrap_double" ];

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
const { skip } = await setup({ shipped: `${ROOT}skinnedavatartattoobrdf.sm_depth`, path: "/custom/interior/interior-avatar-lightmapbake-device-tap.fx", source: TATTOO_SOURCE, tapShipped: pixel => pixel, lit: "Main", material: {}, shippedTextures: [], makeMaps: () => ({ maps: {}, nanNormal: [] }) });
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

const OBJECT_PS = layoutOf(OBJECT_HEADER, "InteriorObjectDataPS");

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

// The interior frame: sun, ambient and fog colours, fog distances, the shadow texel, and a viewport.
const FRAME = {
    sunDirWorld: [ ...normalize3([ 0.4, 0.8, 0.45 ]), 0 ],
    sceneFogColor: [ 0.25, 0.3, 0.45, 1 ],
    sceneAmbientColor: [ 0.3, 0.25, 0.2, 1 ],
    sunDiffuseColor: [ 1.2, 0.95, 0.7, 1 ],
    sunSpecularColor: [ 0.9, 0.8, 0.6, 1 ],
    maxFogAmount: [ 0.6 ],
    maxFogDistance: [ 3.4 ],
    minFogDistance: [ 1.9 ],
    cullDirection: [ 1 ],
    shScale: [ 0.7 ],
    shadowCount: [ 4 ],
    invShadowSize: [ 1 / 64 ],
    radius: [ 3.3 ],
    viewPort: [ 0.9, 0.85, 0.04, 0.07 ]
};

// Six interior lights about the grid (whose skinned world positions lie within about 1.2 of the origin): points, with
// spot cosines 3 and 2 so the cone term is 1, and spots whose cones (outer, inner) take some pixels, fade over some and
// leave the rest. Position w is the range, colour w the falloff; exData xy are the shadow-caster influences, unread.
const LIGHTS = [
    { position: [ 0.6, 0.5, 1.4, 4 ], color: [ 1.3, 0.9, 0.6, 1.5 ], exData: [ 0.3, 0.7, 3, 2 ], spotDirection: [ 0, 0, -1, 0 ] },
    { position: [ -0.8, 0.2, 1.1, 3 ], color: [ 0.4, 0.8, 1.2, 2 ], exData: [ 0.1, 0.2, 0.55, 0.85 ], spotDirection: [ ...normalize3([ 0.7, -0.15, -1 ]), 0 ] },
    { position: [ 0.2, -1.1, 0.9, 2.6 ], color: [ 0.9, 0.5, 0.9, 1 ], exData: [ 0, 0, 0.7, 0.9 ], spotDirection: [ ...normalize3([ -0.1, 1, -0.8 ]), 0 ] },
    { position: [ 1.5, -0.3, 0.4, 3.5 ], color: [ 0.6, 1.1, 0.5, 3 ], exData: [ 0.5, 0.5, 3, 2 ], spotDirection: [ 1, 0, 0, 0 ] },
    { position: [ -0.4, 1.3, 0.8, 5 ], color: [ 0.7, 0.6, 1.4, 1.2 ], exData: [ 0, 0, 0.6, 0.8 ], spotDirection: [ ...normalize3([ 0.3, -1, -0.5 ]), 0 ] },
    { position: [ 0.1, 0.1, -1.6, 4.5 ], color: [ 1, 0.8, 0.3, 2.5 ], exData: [ 0, 0, 3, 2 ], spotDirection: [ 0, 1, 0, 0 ] }
];

/**
 * The first four lights' shadow view projections, as the registers PerObjectPS.spotLights holds: projected x, y, z and
 * w are the world position's dot products with registers 0 to 3, w about 1, xy within about 0.1 to 0.9.
 *
 * @param {number} k The light.
 * @returns {number[][]} The registers.
 */
const spotLight = k => [ [ 0.32 + 0.02 * k, 0.04, -0.06, 0.5 ], [ 0.03, -0.3 - 0.02 * k, 0.05, 0.5 ], [ 0.01, 0.02, 0.1, 0.3 ], [ 0.04 * k, -0.03, 0.06, 1 ] ];

/**
 * The interior buffers: PerFrameVS (cb1), PerFramePS (cb2), PerObjectVS (cb3) and PerObjectPS (cb4).
 *
 * @param {{ frame?: object, world?: number[][], count?: number, lights?: object[], spotLights?: number[][][] }} [c]
 *   Frame members over FRAME, the world transform's rows, the light count, the lights and their shadow view
 *   projections.
 * @returns {{ cb1: GPUBuffer, cb2: GPUBuffer, cb3: GPUBuffer, cb4: GPUBuffer }} The buffers.
 */
function interiorBuffers(c = {})
{
    const f = { ...FRAME, ...c.frame };
    const world = c.world === undefined ? scene.world : c.world;
    const lights = c.lights === undefined ? LIGHTS : c.lights;
    const object = { pointLightsCount: [ c.count === undefined ? 6 : c.count, 0, 0, 0 ], shadowCaster0: [ 1000, 0, 0, 1 ], shadowCaster1: [ 0, 1000, 0, 1 ] };
    for (let k = 0; k < lights.length; k++)
    {
        object[`lights[${k}].position`] = lights[k].position;
        object[`lights[${k}].color`] = lights[k].color;
        object[`lights[${k}].exData`] = lights[k].exData;
        object[`lights[${k}].spotDirection`] = lights[k].spotDirection;
        object[`lights[${k}].boxTransformRow3`] = [ 0.1 * k, 0.2, 0.3, 0.4 ];
        object[`lights[${k}].boxTransformRow4`] = [ 0.5, 0.6 * k, 0.7, 0.8 ];
    }
    for (let k = 0; k < 4; k++) object[`spotLights[${k}]`] = c.spotLights === undefined ? spotLight(k) : c.spotLights[k];
    return {
        cb1: constantBuffer(FRAME_VS, { ViewInverseTransposeMat: scene.inverseView, sunDirWorld: f.sunDirWorld, sceneFogColor: f.sceneFogColor, ViewProjectionMat: scene.viewProjection, ViewMat: SPARE, ProjectionMat: SPARE }),
        cb2: constantBuffer(FRAME_PS, { ViewInverseTransposeMat: scene.inverseView, ViewProjectionMat: scene.viewProjection, ViewProjInverse: SPARE, sceneAmbientColor: f.sceneAmbientColor, sceneFogColor: f.sceneFogColor, sunDirWorld: f.sunDirWorld, sunDiffuseColor: f.sunDiffuseColor, sunSpecularColor: f.sunSpecularColor, maxFogAmount: f.maxFogAmount, maxFogDistance: f.maxFogDistance, minFogDistance: f.minFogDistance, cullDirection: f.cullDirection, shScale: f.shScale, shadowCount: f.shadowCount, invShadowSize: f.invShadowSize, radius: f.radius, viewPort: f.viewPort }),
        cb3: constantBuffer(OBJECT_VS, { ...JOINTS, WorldMat: world, WorldPos: [ world[3][0], world[3][1], world[3][2] ] }),
        cb4: constantBuffer(OBJECT_PS, object)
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
        const path = `${ROOT}${name}.sm_depth`;
        const bytes = await resources.Read(path);
        const file = `/custom/interior/${name}.fx`;
        const compiled = CompileEffectFile(file, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
        const analysis = readEffectAnalysis(bytes, { source: path });
        const pixel = mainPass(analysis).stageInputs.find(s => s.stageType === 1);
        effects[name] = {
            shipped: translateShipped(bytes, path).get("Main"),
            ours: compileOurs(`/custom/interior/interior-avatar-lightmapbake-${name}.fx`, `#include "${name}.fx"\n`).get("Main"),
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
 * The scatter's maps, of random texels: Lightmap; Stretchmap's xy up to 4, so the taps reach about 8 texels; SkinMap's
 * x, or 0 for no stretch; Noisemap's x, the turn.
 *
 * @param {number} seed The hash seed.
 * @param {boolean} [stretch] Whether SkinMap scales the taps out (else 0, every tap at the centre).
 * @returns {Object<string, GPUTextureView>} The maps by name.
 */
function scatterMaps(seed, stretch = true)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    return {
        Lightmap: rgba((x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), r(x, y, 4) ]),
        Stretchmap: rgba((x, y) => [ 4 * r(x, y, 5), 4 * r(x, y, 6), r(x, y, 7), 1 ]),
        SkinMap: rgba((x, y) => [ stretch ? r(x, y, 8) : 0, r(x, y, 9), 0, 1 ]),
        Noisemap: rgba((x, y) => [ r(x, y, 10), r(x, y, 11), 0, 1 ])
    };
}

/**
 * The unwraps' maps, of random texels: the normal map's xy within 0.25 to 0.75, so the decoded xy stays inside length 1
 * (no CE-284 normal); the wrinkle maps; DiffuseMap's alpha, the cutout; SpecularMap's alpha, the glow; SkinMap's
 * green, the ambient's share; each shadow map's nearest caster from 0.15 to 0.75 of its light's range, about the
 * pixels' own distances; NoiseMap's x, the turn of the shadow taps.
 *
 * @param {number} seed The hash seed.
 * @returns {Object<string, GPUTextureView>} The maps by name.
 */
function unwrapMaps(seed)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const maps = {
        NormalMap: rgba((x, y) => [ 0.25 + 0.5 * r(x, y, 1), 0.25 + 0.5 * r(x, y, 2), r(x, y, 3), r(x, y, 4) ]),
        WrinkleNormalMap: rgba((x, y) => [ r(x, y, 5), r(x, y, 6), r(x, y, 7), r(x, y, 8) ]),
        WrinkleNormalCorrectionMap: rgba((x, y) => [ r(x, y, 9), r(x, y, 10), r(x, y, 11), r(x, y, 12) ]),
        WrinkleZoneMap: rgba((x, y) => [ r(x, y, 13), r(x, y, 14), r(x, y, 15), r(x, y, 16) ]),
        WrinkleDiffuseMap: rgba((x, y) => [ r(x, y, 17), r(x, y, 18), r(x, y, 19), 1 ]),
        DiffuseMap: rgba((x, y) => [ r(x, y, 20), r(x, y, 21), r(x, y, 22), r(x, y, 23) ]),
        SpecularMap: rgba((x, y) => [ r(x, y, 24), r(x, y, 25), r(x, y, 26), r(x, y, 27) ]),
        SkinMap: rgba((x, y) => [ r(x, y, 28), r(x, y, 29), r(x, y, 30), 1 ]),
        NoiseMap: rgba((x, y) => [ r(x, y, 31), r(x, y, 32), 0, 1 ])
    };
    for (let k = 0; k < 4; k++) maps[`SpotlightShadow${k}`] = rgba((x, y) => [ 0.15 + 0.6 * r(x, y, 40 + k), 0, 0, 1 ]);
    return maps;
}

const TRANSFORM_UV = [ 0.1, -0.2, 1.3, 0.9 ];

const SKIN = {
    TransformUV0: TRANSFORM_UV,
    MaterialCutoutColor: [ 0.3, 0.2, 0.1, 1.6 ],
    WrinkleNormalStrength1: [ 0.3, 0.2, 0.4, 0.1 ],
    WrinkleNormalStrength2: [ 0.1, 0.5, 0.2, 0.3 ],
    WrinkleNormalStrength3: [ 0.4, 0.1, 0.1, 0.2 ],
    WrinkleParams: [ 0.8, 0.6, 0, 0 ],
    SkinGlowThreshold: [ 0.6 ],
    SkinGlowColor: [ 0.5, 0.3, 0.2, 1 ]
};

// A second world transform: turned, scaled and moved.
const WORLD2 = [ [ 0.9, 0.3, -0.2, 0 ], [ -0.35, 1.2, 0.1, 0 ], [ 0.15, -0.05, 0.8, 0 ], [ 0.2, 0.1, -0.3, 1 ] ];

// ---------------------------------------------------------------- tests
test("the Main pass states of all four, ours against the shipped, by name", { skip }, () =>
{
    for (let i = 0; i < NAMES.length; i++)
    {
        const { shipped, ours } = effects[NAMES[i]].states;
        measured.push([ `${NAMES[i]} states`, 0, effects[NAMES[i]].states ]);
        assert.deepEqual(ours, shipped, NAMES[i]);
    }
});

test("skinnedavatarbrdfstretchmap: the stretch from the screen-space change of the skinned world position, the grid at its first texture coordinate, through two world transforms", { skip }, async () =>
{
    const results = [];
    for (const [ label, world ] of [ [ "world", undefined ], [ "second world", WORLD2 ] ])
    {
        const { r } = await drawCase("skinnedavatarbrdfstretchmap", { scene: { world }, maps: {} });
        results.push([ `stretchmap, ${label}`, r ]);
        measured.push([ `stretchmap, ${label}`, 0, r ]);
    }
    for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1], W * H - 10);
});

test("lightmapscatter: the shipped weights and samples are ours by default; 13 taps turned by Noisemap and scaled by Stretchmap and SkinMap, with those and with others set on both sides, and with no stretch", { skip }, async () =>
{
    const { shipped, ours } = effects.lightmapscatter;
    for (const name of [ "blurJitteredWeights", "blurJitteredSamples" ])
    {
        const s = shipped.constants.find(k => k.name === name), o = ours.constants.find(k => k.name === name);
        const values = (stage, k) => Array.from(new Float32Array(new Uint8Array(stage.defaults.subarray(k.offset, k.offset + 13 * 16 - 8)).buffer));
        assert.deepEqual(values(ours, o), values(shipped, s), name);
    }
    const weights = [], samples = [];
    for (let i = 0; i < 13; i++)
    {
        weights.push(0.02 + 0.1 * hash(i, 1, 7), 0.02 + 0.1 * hash(i, 2, 7), 0.02 + 0.1 * hash(i, 3, 7), 0);
        samples.push(12 * hash(i, 4, 7) - 6, 12 * hash(i, 5, 7) - 6, 0, 0);
    }
    const cases = [
        [ "seed 101", { maps: scatterMaps(101) } ],
        [ "seed 202", { maps: scatterMaps(202) } ],
        [ "no stretch", { maps: scatterMaps(303, false) } ],
        [ "other weights and samples", { maps: scatterMaps(404), material: { blurJitteredWeights: weights, blurJitteredSamples: samples } } ]
    ];
    const results = [];
    for (let i = 0; i < cases.length; i++)
    {
        const { r } = await drawCase("lightmapscatter", { quad: true, ...cases[i][1] });
        results.push([ `lightmapscatter, ${cases[i][0]}`, r ]);
        measured.push([ `lightmapscatter, ${cases[i][0]}`, 0, r ]);
    }
    for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1], W * H);
});

for (const name of [ "skinnedavatarbrdflightmapunwrap_single", "skinnedavatarbrdflightmapunwrap_double" ])
{
    test(`${name}: the skins' normal, SkinMap by the ambient to 2.2, 2, 4 and 6 interior lights with the first four shadowed, and the glow, at cullDirection 1 and -1, as shipped`, { skip }, async () =>
    {
        const cases = [
            [ "2 lights", { scene: { count: 2 } } ],
            [ "4 lights", { scene: { count: 4 } } ],
            [ "6 lights", { scene: { count: 6 } } ],
            [ "6 lights, cull -1", { scene: { count: 6, frame: { cullDirection: [ -1 ] } } } ],
            [ "3 lights, other ambient and shadow texel, no glow", { scene: { count: 3, frame: { sceneAmbientColor: [ 0.6, 0.1, 0.35, 1 ], invShadowSize: [ 1 / 37 ] } }, material: { ...SKIN, SkinGlowThreshold: [ 2 ] } } ],
            [ "6 lights, second world", { scene: { count: 6, world: WORLD2 } } ]
        ];
        const results = [];
        for (let i = 0; i < cases.length; i++)
        {
            const { r } = await drawCase(name, { material: SKIN, maps: unwrapMaps(505), ...cases[i][1] });
            results.push([ `${name}, ${cases[i][0]}`, r ]);
            measured.push([ `${name}, ${cases[i][0]}`, 505, r ]);
        }
        for (let i = 0; i < results.length; i++) assertMatch(results[i][0], results[i][1], W * H - 10);
    });
}

test("negative controls: our world, scatter weights, light count, a light's position, a shadow view projection, the shadow texel or the cull direction changed differ from the shipped stage", { skip }, async () =>
{
    const unwrap = { material: SKIN, maps: unwrapMaps(606), scene: { count: 6 } };
    const moved = LIGHTS.map((light, k) => (k === 1 ? { ...light, position: [ -0.7, 0.2, 1.1, 3 ] } : light));
    const turned = [ spotLight(0), spotLight(1), [ [ 0.3, 0.04, -0.06, 0.5 ], [ 0.03, -0.34, 0.05, 0.5 ], [ 0.01, 0.02, 0.1, 0.3 ], [ 0.08, -0.03, 0.06, 1 ] ], spotLight(3) ];
    const weights = [];
    for (let i = 0; i < 13; i++) weights.push(0.05, 0.05, 0.05, 0);
    const controls = [
        [ "world", await drawCase("skinnedavatarbrdfstretchmap", { maps: {}, oursScene: { world: WORLD2 } }) ],
        [ "scatter weights", await drawCase("lightmapscatter", { quad: true, maps: scatterMaps(606), ours: { blurJitteredWeights: weights } }) ],
        [ "light count", await drawCase("skinnedavatarbrdflightmapunwrap_single", { ...unwrap, oursScene: { count: 4 } }) ],
        [ "light position", await drawCase("skinnedavatarbrdflightmapunwrap_single", { ...unwrap, oursScene: { lights: moved } }) ],
        [ "shadow view projection", await drawCase("skinnedavatarbrdflightmapunwrap_double", { ...unwrap, oursScene: { spotLights: turned } }) ],
        [ "shadow texel", await drawCase("skinnedavatarbrdflightmapunwrap_double", { ...unwrap, oursScene: { frame: { invShadowSize: [ 1 / 50 ] } } }) ],
        [ "cull direction", await drawCase("skinnedavatarbrdflightmapunwrap_single", { ...unwrap, oursScene: { frame: { cullDirection: [ -1 ] } } }) ]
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
