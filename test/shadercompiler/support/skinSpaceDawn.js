// The Dawn harness of the V5 space avatar tests (interior-skin-double-space-shipped.test.js,
// interior-skin-double-transparent-space-shipped.test.js, interior-skin-single-space-shipped.test.js, interior-avatar-linear-space-shipped.test.js,
// interior-avatar-brdf-space-shipped.test.js, interior-avatar-portrait-space-shipped.test.js,
// interior-avatar-eye-space-shipped.test.js, interior-avatar-glass-space-shipped.test.js and
// interior-avatar-hair-space-shipped.test.js): each compares one of our space entries against its shipped .sm_depth
// container, translated to WGSL by the format reader.
//
// It compiles our effect with the test's tap technique and translates the shipped Main passes and, where the effect
// has one, its Shadow pass; makes the
// pipelines, bindings and textures; draws one point per pixel whose varyings come from one storage record, or a skinned
// grid through the real vertex stages; and reads the rgba32float targets back. The test gives what is its own effect's:
// the paths, the tap, the material, the shipped textures' registers and the maps.
//
// Game files are never committed: the shipped container is read through tools-core's service, and setup reports a skip
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "@carbonenginejs/resources/formats/carbonEffect";
import { CjsWebgpuFormat } from "@carbonenginejs/resources/formats/webgpu";
import { readLibraryFile } from "../../../scripts/shadercompiler/compile-library.mjs";
import { mat4, quat } from "../../../npm/dist/global/math/index.js";
import { getDevice } from "./dawn.js";
import { clientResources } from "../../support/clientResources.js";

/**
 * One technique's first pass, compiled or translated.
 *
 * @typedef {object} SkinTechnique
 * @property {string} vertex The vertex WGSL.
 * @property {string} pixel The pixel WGSL.
 * @property {{ constants: object[], defaults: Uint8Array }} vertexConstants The vertex stage's constants and default
 *   bytes.
 * @property {object[]} constants The pixel stage's constants.
 * @property {Uint8Array} defaults The pixel stage's default bytes.
 */

/**
 * The effect a skin test compares, and what is its own.
 *
 * @typedef {object} SkinSpaceEffect
 * @property {string} shipped The shipped container's res:/ path.
 * @property {string} path The library path of our tap effect.
 * @property {string} source Our tap effect: our effect, plus a Tap technique whose pixel stage writes the colour Main
 *   has before fog and output.
 * @property {number} [glowRegister] The shipped Main pixel stage's cb0 register of SkinGlowColor, where the shipped
 *   stage is tapped by default.
 * @property {(pixel: string) => string} [tapShipped] Taps the translated shipped lit pixel stage where the test
 *   compares it, for an effect with no glow; the glow tap at glowRegister when absent.
 * @property {string} lit The shipped pass the tap and drawLit compare, "Main/1" for a pass 1.
 * @property {Object<string, number[]>} material The material, the same on both sides.
 * @property {string[]} shippedTextures The shipped Main pixel stage's textures, t0 on: a map's name, or "one" or
 *   "noise" for a scene input held at 1 or 0.3.
 * @property {(seed: number, options?: { specular?: boolean }) => SkinMaps} makeMaps The per-pixel maps.
 */

/**
 * The per-pixel maps.
 *
 * @typedef {object} SkinMaps
 * @property {Object<string, GPUTextureView>} maps The texture views by name.
 * @property {boolean[]} nanNormal Which pixels have the CE-284 normal.
 */

/**
 * A light: its position from the origin and a length whose square root is exact.
 *
 * @typedef {object} SkinLight
 * @property {number[]} position The position.
 * @property {number} distance Its length.
 */

/**
 * A case both sides draw.
 *
 * @typedef {object} SkinCase
 * @property {SkinLight} light The light.
 * @property {number} cull The cull direction.
 * @property {Object<string, number[]>} material Material constants over the effect's material, on both sides.
 * @property {Object<string, GPUTextureView>} maps The maps.
 * @property {boolean[]} [nanNormal] Which pixels have the CE-284 normal.
 * @property {Float32Array} [records] The per-pixel records.
 * @property {Object<string, number[]>} [ours] Our side's material overrides.
 * @property {number} [oursCull] Our side's cull direction, when it differs.
 * @property {number[]} [sunDirection] Our side's sun, when it differs from the light's direction.
 */

/**
 * A group-zero resource a WGSL module declares.
 *
 * @typedef {object} SkinBinding
 * @property {number} binding The binding.
 * @property {string} name The WGSL name.
 * @property {string} stage "vertex" or "pixel".
 * @property {number} visibility The shader stages.
 * @property {string} type The WGSL type.
 * @property {object} layout The bind group layout entry's resource layout.
 */

/**
 * A render pipeline and its group-zero bindings.
 *
 * @typedef {object} SkinPipeline
 * @property {GPURenderPipeline} pipeline The pipeline.
 * @property {GPUBindGroupLayout} group0 The group-zero layout.
 * @property {SkinBinding[]} bindings The group-zero bindings.
 * @property {number} targets The colour targets.
 * @property {boolean} records Whether it draws one point per record.
 */

/**
 * Two colour targets compared.
 *
 * @typedef {object} SkinComparison
 * @property {number} cases The pixels both cover.
 * @property {number} covOnlyOne The pixels one covers.
 * @property {number} nonFinite The non-finite channels.
 * @property {number} maxAbs The largest absolute difference.
 * @property {number} maxRel The largest relative difference, against the larger magnitude, over values above 1e-4.
 * @property {number} overSpecular The channels over the specular tolerance (2e-4 relative plus 1e-6).
 */

/**
 * What setup builds.
 *
 * @typedef {object} SkinSpace
 * @property {string|false} skip Why the file skips, or false.
 * @property {Map<string, SkinTechnique>} [shipped] The shipped Main passes, and Shadow where the effect has one, by
 *   pass name ("Main" for pass 0, "Main/1" for pass 1).
 * @property {Map<string, SkinTechnique>} [ours] Our passes, by the same names.
 * @property {Object<string, SkinPipeline>} [pipelines] The record pipelines: shippedTap and oursTap; shippedMain and
 *   oursMain, and shippedMain/n and oursMain/n for a later Main pass; shippedShadow and oursShadow where the shipped
 *   effect has a Shadow technique; and oursDepth where ours has a Depth technique.
 */

/**
 * The scene's matrices as register rows.
 *
 * @typedef {object} SkinSceneRegisters
 * @property {number[][]} viewProjection The view projection, transposed.
 * @property {number[][]} inverseView The inverse view's rows.
 * @property {number[][]} world The world transform's rows.
 * @property {Object<number, number[]>} joints The joints' three rows each, by register.
 */

export const W = 64;
export const H = 48;
export const SENTINEL = -12345;
export const DIFFUSE_TOLERANCE = 1e-6;
const SPECULAR_TOLERANCE = 2e-4;
const f = Math.fround;

// ---------------------------------------------------------------- compiling both sides
/**
 * Compiles our effect with the tap technique for WebGPU at sm_depth.
 *
 * @param {string} path The tap effect's library path.
 * @param {string} source The tap effect.
 * @param {number} [permutation=0] The permutation kept, by its index in the compiled order.
 * @returns {Map<string, SkinTechnique>} Each technique's stages, with their constants and default bytes.
 */
export function compileOurs(path, source, permutation = 0)
{
    const read = file => (file === path ? source : readLibraryFile(file));
    const results = [];
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return {
            Create: () => compiler.Create(),
            CompileEffect: (text, defines, result) =>
            {
                const ok = compiler.CompileEffect(text, defines, result);
                results.push(result);
                return ok;
            }
        };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const { messages } = CompileEffectFile(path, { read, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
    assert.deepEqual(messages, []);
    const techniques = new Map();
    for (const technique of results[permutation].techniques)
    {
        technique.passes.forEach(({ stages }, index) =>
        {
            const text = stage => (typeof stage.shaderData === "string" ? stage.shaderData : new TextDecoder().decode(stage.shaderData));
            const vertex = stages.find(stage => stage.type === 0), pixel = stages.find(stage => stage.type === 1);
            techniques.set(passName(technique.name, index), {
                vertex: text(vertex),
                pixel: text(pixel),
                vertexConstants: { constants: vertex.constants, defaults: vertex.defaultValues },
                constants: pixel.constants,
                defaults: pixel.defaultValues
            });
        });
    }
    return techniques;
}

/**
 * A pass's name: its technique's for pass 0, "technique/n" for pass n.
 *
 * @param {string} technique The technique.
 * @param {number} index The pass.
 * @returns {string} The name.
 */
function passName(technique, index)
{
    return index ? `${technique}/${index}` : technique;
}

/**
 * The shipped container's Main passes, and its Shadow pass where it has one, translated, with their stages' constants
 * and defaults.
 *
 * @param {Uint8Array} bytes The shipped container.
 * @param {string} source The container's res:/ path.
 * @returns {Map<string, SkinTechnique>} The passes, by name, as compileOurs gives ours.
 */
export function translateShipped(bytes, source)
{
    const { effectDescription } = readEffectAnalysis(bytes, { source });
    const techniques = new Map();
    for (const technique of effectDescription.techniques.filter(t => t.name === "Main" || t.name === "Shadow"))
    {
        technique.passes.forEach((pass, index) =>
        {
            const built = CjsWebgpuFormat.buildEffect(bytes, { source, mode: "selected", selection: { techniqueName: technique.name, passIndex: index, stageNames: [ "vertex", "pixel" ] } });
            const code = stageName => built.wgsl.shaders.find(shader => shader.stageName === stageName).code;
            const pixel = pass.stageInputs.find(s => s.stageType === 1), vertex = pass.stageInputs.find(s => s.stageType === 0);
            techniques.set(passName(technique.name, index), {
                vertex: code("vertex"),
                pixel: code("pixel"),
                vertexConstants: { constants: vertex.constants, defaults: vertex.constantValues },
                constants: pixel.constants,
                defaults: pixel.constantValues
            });
        });
    }
    return techniques;
}

/**
 * The shipped Main pixel stage, writing the colour it has after the light loop and the glow, before its filmic curve
 * and power of 1 / 2.2: the sum that adds SkinGlowColor to the lights.
 *
 * @param {string} pixel The translated stage.
 * @param {number} glowRegister SkinGlowColor's cb0 register.
 * @returns {string} The tapped stage.
 */
function tapGlow(pixel, glowRegister)
{
    const glow = [ ...pixel.matchAll(new RegExp(`let (value\\d+): vec3<f32> = \\(\\(vec3<f32>\\(cb0\\[${glowRegister}\\]\\.x, cb0\\[${glowRegister}\\]\\.y, cb0\\[${glowRegister}\\]\\.z\\)`, "gu")) ];
    assert.equal(glow.length, 1, "the glow sum");
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = exp2\([^;]*\);/gu) ];
    assert.equal(write.length, 1, "the colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${glow[0][1]};`);
}

// ---------------------------------------------------------------- device and resources
let device;
let nearest;
let comparison;
const dummies = {};

/**
 * Parses a WGSL module's group-zero resources into bind group layout entries.
 *
 * @param {string} code The WGSL.
 * @param {number} visibility The shader stage.
 * @param {string} stage "vertex" or "pixel", which keys the stage's own resources.
 * @returns {SkinBinding[]} The entries.
 */
function parseBindings(code, visibility, stage)
{
    const out = [];
    const re = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var(<[^>]+>)?\s+(\w+)\s*:\s*([^;]+);/gu;
    for (const [ , group, binding, space, name, type ] of code.matchAll(re))
    {
        if (+group !== 0) continue;
        const entry = { binding: +binding, name, stage, visibility, type: type.trim() };
        if (space !== undefined && space.includes("uniform")) entry.layout = { buffer: { type: "uniform" } };
        else if (space !== undefined && space.includes("storage")) entry.layout = { buffer: { type: "read-only-storage" } };
        else if (/^sampler_comparison/u.test(type)) entry.layout = { sampler: { type: "comparison" } };
        else if (/^sampler/u.test(type)) entry.layout = { sampler: { type: "non-filtering" } };
        else if (/^texture_depth_2d/u.test(type)) entry.layout = { texture: { sampleType: "depth", viewDimension: "2d" } };
        else
        {
            const viewDimension = /cube/u.test(type) ? "cube" : /2d_array/u.test(type) ? "2d-array" : "2d";
            const sampleType = /<u32>/u.test(type) ? "uint" : /<i32>/u.test(type) ? "sint" : "unfilterable-float";
            entry.layout = { texture: { sampleType, viewDimension } };
        }
        out.push(entry);
    }
    return out;
}

/**
 * A uniform buffer holding some data.
 *
 * @param {Float32Array} data The data.
 * @returns {GPUBuffer} The buffer.
 */
export function uniformBuffer(data)
{
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
}

/**
 * A storage buffer holding some data, at least 16 bytes.
 *
 * @param {Float32Array|Uint32Array} data The data.
 * @returns {GPUBuffer} The buffer.
 */
function storageBuffer(data)
{
    const buffer = device.createBuffer({ size: Math.max(16, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
}

/**
 * A texture holding some data, as a view.
 *
 * @param {string} format The texture format.
 * @param {number} w The width.
 * @param {number} h The height.
 * @param {ArrayBufferView|ArrayBufferView[]} data The texels, or each mip level's texels from the largest down, each
 *   level half the one above.
 * @param {number} bytesPerTexel The bytes of one texel.
 * @param {{ layers?: number, dimension?: string }} [options] The layers and the view dimension.
 * @returns {GPUTextureView} The view.
 */
export function texture(format, w, h, data, bytesPerTexel, { layers = 1, dimension = "2d" } = {})
{
    const levels = Array.isArray(data) ? data : [ data ];
    const made = device.createTexture({ size: [ w, h, layers ], format, mipLevelCount: levels.length, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    levels.forEach((level, mipLevel) =>
    {
        const lw = Math.max(1, w >> mipLevel), lh = Math.max(1, h >> mipLevel);
        device.queue.writeTexture({ texture: made, mipLevel }, level, { bytesPerRow: lw * bytesPerTexel, rowsPerImage: lh }, [ lw, lh, layers ]);
    });
    return made.createView({ dimension });
}

/** A 1x1 rgba32float texture of one value. */
const solid = value => texture("rgba32float", 1, 1, new Float32Array(value), 16);

/**
 * The resource for a binding: the caller's by "stage:name" or by name, else a zero of the binding's type.
 *
 * @param {SkinBinding} entry A parseBindings entry.
 * @param {object} bound The caller's resources.
 * @returns {GPUBuffer|GPUTextureView|GPUSampler} The resource.
 */
function resourceFor(entry, bound)
{
    const given = bound[`${entry.stage}:${entry.name}`] ?? bound[entry.name];
    if (given) return given;
    const { type } = entry;
    if (entry.layout.buffer !== undefined && entry.layout.buffer.type === "uniform") return uniformBuffer(new Float32Array(4 * +/, (\d+)>/u.exec(type)[1]));
    if (entry.layout.buffer) return storageBuffer(new Uint32Array(64));
    if (entry.layout.sampler) return entry.layout.sampler.type === "comparison" ? comparison : nearest;
    if (/^texture_depth_2d/u.test(type)) return dummies.depth;
    if (/cube/u.test(type)) return dummies.cube;
    if (/2d_array/u.test(type)) return dummies.array;
    if (/<u32>/u.test(type)) return dummies.uint;
    return dummies.zero;
}

/**
 * A constant buffer of registers, from register rows.
 *
 * @param {number} count The registers.
 * @param {Object<number, number[]>} rows The rows to set, by register.
 * @returns {Float32Array} The data.
 */
export function registers(count, rows)
{
    const data = new Float32Array(count * 4);
    for (const [ r, values ] of Object.entries(rows)) data.set(values.map(f), +r * 4);
    return data;
}

/**
 * A stage's local constants: its defaults with some set by name.
 *
 * @param {SkinTechnique} stage A compiled or shipped technique, whose pixel stage's constants these are.
 * @param {string} code The stage's WGSL, which sizes cb0.
 * @param {Object<string, number[]>} values The constants to set.
 * @returns {Float32Array} The data.
 */
export function localConstants(stage, code, values)
{
    const count = +/var<uniform> cb0\s*:\s*array<vec4<f32>, (\d+)>/u.exec(code)[1];
    const data = new Float32Array(count * 4);
    new Uint8Array(data.buffer).set(stage.defaults.subarray(0, Math.min(stage.defaults.byteLength, data.byteLength)));
    for (const constant of stage.constants)
    {
        if (values[constant.name]) data.set(values[constant.name].map(f), constant.offset / 4);
    }
    return data;
}

/**
 * Creates a render pipeline for a vertex and pixel pair.
 *
 * @param {string} vertex The vertex WGSL.
 * @param {string} pixel The pixel WGSL.
 * @param {{ buffers?: object[], records?: boolean, targets?: number }} options Vertex buffers, or one point per
 *   record; and the colour targets.
 * @returns {Promise<SkinPipeline>} The pipeline and its group-zero bindings.
 */
export async function pipeline(vertex, pixel, { buffers = [], records = false, targets = 1 })
{
    const byBinding = new Map();
    for (const entry of [ ...parseBindings(vertex, GPUShaderStage.VERTEX, "vertex"), ...parseBindings(pixel, GPUShaderStage.FRAGMENT, "pixel") ])
    {
        const had = byBinding.get(entry.binding);
        if (had) had.visibility |= entry.visibility;
        else byBinding.set(entry.binding, entry);
    }
    const bindings = [ ...byBinding.values() ].sort((a, b) => a.binding - b.binding);
    const group0 = device.createBindGroupLayout({ entries: bindings.map(b => ({ binding: b.binding, visibility: b.visibility, ...b.layout })) });
    const layouts = [ group0 ];
    if (records) layouts.push(device.createBindGroupLayout({ entries: [ { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } } ] }));
    device.pushErrorScope("validation");
    const made = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
        vertex: { module: device.createShaderModule({ code: vertex }), entryPoint: "main", buffers },
        fragment: { module: device.createShaderModule({ code: pixel }), entryPoint: "main", targets: Array.from({ length: targets }, () => ({ format: "rgba32float" })) },
        primitive: { topology: records ? "point-list" : "triangle-list", cullMode: "none" }
    });
    const error = await device.popErrorScope();
    assert.equal(error, null, error === null ? "" : error.message);
    return { pipeline: made, group0, bindings, targets, records };
}

/**
 * Draws into cleared rgba32float targets and reads them back.
 *
 * @param {SkinPipeline} entry A pipeline() result.
 * @param {object} bound The resources by name.
 * @param {{ records?: Float32Array, vertexBuffer?: GPUBuffer, vertexCount?: number }} geometry The records, or the vertices.
 * @returns {Promise<Float32Array[]>} The targets.
 */
export async function draw(entry, bound, { records, vertexBuffer, vertexCount })
{
    device.pushErrorScope("validation");
    const entries = entry.bindings.map(b =>
    {
        const resource = resourceFor(b, bound);
        return { binding: b.binding, resource: resource instanceof GPUBuffer ? { buffer: resource } : resource };
    });
    const group = device.createBindGroup({ layout: entry.group0, entries });
    const targets = Array.from({ length: entry.targets }, () => device.createTexture({ size: [ W, H ], format: "rgba32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: targets.map(t => ({ view: t.createView(), loadOp: "clear", storeOp: "store", clearValue: [ SENTINEL, SENTINEL, SENTINEL, SENTINEL ] })) });
    pass.setPipeline(entry.pipeline);
    pass.setBindGroup(0, group);
    if (entry.records)
    {
        pass.setBindGroup(1, device.createBindGroup({ layout: entry.pipeline.getBindGroupLayout(1), entries: [ { binding: 0, resource: { buffer: storageBuffer(records) } } ] }));
        pass.draw(W * H);
    }
    else
    {
        pass.setVertexBuffer(0, vertexBuffer);
        pass.draw(vertexCount);
    }
    pass.end();
    const reads = targets.map(t =>
    {
        const buffer = device.createBuffer({ size: W * H * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        encoder.copyTextureToBuffer({ texture: t }, { buffer, bytesPerRow: W * 16 }, [ W, H ]);
        return buffer;
    });
    device.queue.submit([ encoder.finish() ]);
    const error = await device.popErrorScope();
    assert.equal(error, null, error === null ? "" : error.message);
    const out = [];
    for (const buffer of reads)
    {
        await buffer.mapAsync(GPUMapMode.READ);
        out.push(new Float32Array(buffer.getMappedRange().slice(0)));
        buffer.destroy();
    }
    targets.forEach(t => t.destroy());
    return out;
}

// ---------------------------------------------------------------- per-pixel records
// A record: the pixel, the two texture coordinates, normal, tangent, binormal, eye minus position and its length,
// world position, last-frame clip position; eight vec4. The object-space position the hair's head darkening reads
// (TEXCOORD7) is the w of normal, tangent and binormal.
const RECORD = `struct Rec { pixel: vec4<f32>, uv: vec4<f32>, normal: vec4<f32>, tangent: vec4<f32>, binormal: vec4<f32>, toEye: vec4<f32>, world: vec4<f32>, lastClip: vec4<f32> };
@group(1) @binding(0) var<storage, read> recs: array<Rec>;
fn clipOf(p: vec4<f32>) -> vec4<f32> { return vec4<f32>(p.x / ${W}.0 * 2.0 - 1.0, 1.0 - p.y / ${H}.0 * 2.0, 0.5, 1.0); }`;

// The shipped stages read TEXCOORD0-5 at locations 1-6, and the hair's TEXCOORD7 at 7.
export const RECORD_SHIPPED_VS = `${RECORD}
struct Out { @builtin(position) pos: vec4<f32>, @location(1) o1: vec4<f32>, @location(2) o2: vec4<f32>, @location(3) o3: vec4<f32>, @location(4) o4: vec4<f32>, @location(5) o5: vec4<f32>, @location(6) o6: vec4<f32>, @location(7) o7: vec3<f32> };
@vertex fn main(@builtin(vertex_index) i: u32) -> Out
{
    let r = recs[i];
    var o: Out;
    o.pos = clipOf(r.pixel);
    o.o1 = r.uv;
    o.o2 = vec4<f32>(r.normal.xyz, 0.0);
    o.o3 = vec4<f32>(r.tangent.xyz, 0.0);
    o.o4 = vec4<f32>(r.binormal.xyz, 0.0);
    o.o5 = r.toEye;
    o.o6 = vec4<f32>(r.world.xyz, 0.0);
    o.o7 = vec3<f32>(r.normal.w, r.tangent.w, r.binormal.w);
    return o;
}`;

// Each varying our pixel stages read, by name: the record's vec4 that holds it.
const RECORD_FIELDS = {
    texCoord: "r.uv",
    normal: "r.normal",
    tangent: "r.tangent",
    binormal: "r.binormal",
    eyeOffset: "r.toEye",
    worldPosition: "r.world",
    lastClipPosition: "r.lastClip",
    objectPosition: "vec4<f32>(r.normal.w, r.tangent.w, r.binormal.w, 0.0)"
};

/**
 * A record vertex stage for one of our pixel stages, writing each varying it reads at its location.
 *
 * @param {string} pixel Our pixel WGSL.
 * @returns {string} The vertex WGSL.
 */
export function recordOursVS(pixel)
{
    const stageIn = /struct cjs__StageInData_p\d{4}\s*\{([^}]*)\}/u.exec(pixel)[1];
    const members = [ ...stageIn.matchAll(/@location\((\d+)\) cjs__(\w+?)_p\d{4} : (vec[34])<f32>,/gu) ];
    assert.ok(members.length > 0 && members.every(([ , , name ]) => RECORD_FIELDS[name]));
    const fields = members.map(([ , location, name, type ]) => `@location(${location}) ${name}: ${type}<f32>`).join(", ");
    const writes = members.map(([ , , name, type ]) => `o.${name} = ${RECORD_FIELDS[name]}${type === "vec3" ? ".xyz" : ""};`).join("\n    ");
    return `${RECORD}
struct Out { @builtin(position) pos: vec4<f32>, ${fields} };
@vertex fn main(@builtin(vertex_index) i: u32) -> Out
{
    let r = recs[i];
    var o: Out;
    o.pos = clipOf(r.pixel);
    ${writes}
    return o;
}`;
}

/**
 * A deterministic number in [0, 1) from a pixel and a seed.
 *
 * @param {number} x The pixel x.
 * @param {number} y The pixel y.
 * @param {number} s The seed.
 * @returns {number} The number.
 */
export function hash(x, y, s)
{
    let h = (x * 374761393 + y * 668265263 + s * 2147483647) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A vector scaled to length 1.
 *
 * @param {number[]} v The vector.
 * @returns {number[]} The unit vector.
 */
const norm = v => v.map(x => x / Math.hypot(...v));

/**
 * The records: each pixel at its texel's centre, with a normal leaning toward the light, a skewed and scaled tangent
 * frame, and an eye 1 to 20 units away. Every world position is the origin, so the shipped light's direction is the
 * same at every pixel, and every object-space position is the origin too.
 *
 * @param {number} seed The hash seed.
 * @param {number[]} toward The direction normals lean to.
 * @returns {Float32Array} The records.
 */
export function makeRecords(seed, toward)
{
    const data = new Float32Array(W * H * 32);
    for (let y = 0; y < H; y++)
    {
        for (let x = 0; x < W; x++)
        {
            const rnd = k => hash(x, y, seed + k) * 2 - 1;
            const n = norm(toward.map((v, k) => 0.7 * v + rnd(k)));
            const t = [ 0, 1, 2 ].map(k => (0.8 + 0.4 * hash(x, y, seed + 9)) * rnd(3 + k));
            const b = [ 0, 1, 2 ].map(k => (0.8 + 0.4 * hash(x, y, seed + 10)) * rnd(6 + k));
            const dir = norm(n.map((v, k) => 0.8 * v + rnd(11 + k)));
            const dist = 1 + 19 * hash(x, y, seed + 14);
            const toEye = dir.map(v => f(v * dist));
            const u = (x + 0.5) / W, v = (y + 0.5) / H;
            data.set([ x + 0.5, y + 0.5, 0, 0, u, v, u, v, ...n, 0, ...t, 0, ...b, 0, ...toEye, f(Math.hypot(...toEye)), 0, 0, 0, 0, 0, 0, 0.5, 1 ], (y * W + x) * 32);
        }
    }
    return data;
}

/**
 * The per-pixel maps both skins read: random texels, with the shipped edge cases mixed in. Every 37th pixel's normal
 * map is (1, 1), whose unbent xy has length above 1, so where its cutout is full the shading normal is NaN (the CE-284
 * case). The effect's own scatter lookup is the caller's.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular: boolean, normalAlpha: (x: number, y: number) => number }} options Whether SpecularMap has colour
 *   (else only its alpha), and NormalMap's alpha at a pixel.
 * @returns {SkinMaps} The texture views by name, and which pixels have the CE-284 normal.
 */
export function skinMaps(seed, { specular, normalAlpha })
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W), p), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const nanNormal = [];
    const maps = {
        NormalMap: rgba((x, y, p) =>
        {
            // MaterialCutoutColor.w is 1.6, so the cutout is full where DiffuseMap.a reaches 0.625.
            nanNormal[p] = p % 37 === 0 && f(r(x, y, 28)) * f(1.6) >= 1;
            const m = normalAlpha(x, y);
            return p % 37 === 0 ? [ 1, 1, 0, m ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, m ];
        }),
        WrinkleNormalMap: rgba((x, y) => [ r(x, y, 6), r(x, y, 7), r(x, y, 8), r(x, y, 9) ]),
        WrinkleNormalCorrectionMap: rgba((x, y) => [ r(x, y, 10), r(x, y, 11), r(x, y, 12), r(x, y, 13) ]),
        WrinkleDiffuseMap: rgba((x, y) => [ r(x, y, 14), r(x, y, 15), r(x, y, 16), 1 ]),
        WrinkleZoneMap: rgba((x, y) => [ r(x, y, 17), r(x, y, 18), r(x, y, 19), r(x, y, 20) ]),
        SpecularMap: rgba((x, y) => [ ...(specular ? [ r(x, y, 21), r(x, y, 22), r(x, y, 23) ] : [ 0, 0, 0 ]), 0.85 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ])
    };
    return { maps, nanNormal };
}

// ---------------------------------------------------------------- the light and both sides' resources
/** @type {SkinLight[]} */
export const LIGHTS = [
    { position: [ 3, 4, 0 ], distance: 5 },
    { position: [ -2, 1, 2 ], distance: 3 }
];
const LIGHT_COLOR = [ 1.3, 0.9, 0.6 ];

/**
 * A light's direction from the origin.
 *
 * @param {SkinLight} light The light.
 * @returns {number[]} The direction, in single precision.
 */
export const direction = light => light.position.map(v => f(v / light.distance));

/** @type {SkinSpaceEffect} */
let effect;

/**
 * The shipped side's resources: one interior light at the light's position, radius 1e6 and falloff 64, so its
 * attenuation is exactly 1; its spot cone (cosines 3 and 2) gives a spot term of exactly 1; every spot-shadow map is
 * 1 and the light far beyond its depth, so its shadow is exactly 1; the scene ambient is 0. The two interior shadow
 * casters, which only the gamma BRDF reads, sit 1000 units from the origin with radius 1, so their factors are finite
 * and the light's influences of 0 make them exactly 1 (a zero caster at the origin would give 0 / 0).
 *
 * @param {SkinTechnique} shipped The shipped Main technique.
 * @param {SkinCase} c The case.
 * @returns {object} The resources by name.
 */
export function shippedResources(shipped, c)
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = 1;
    for (let k = 0; k < 4; k++)
    {
        lights.set([ ...c.light.position, 1e6, ...LIGHT_COLOR, 64, 0, 0, 3, 2 ], (1 + 6 * k) * 4);
        lights.set([ 0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1 ], (63 + 4 * k) * 4);
    }
    lights.set([ 1000, 0, 0, 1, 0, 1000, 0, 1 ], 61 * 4);
    const bound = {
        "pixel:cb0": uniformBuffer(localConstants(shipped, shipped.pixel, { ...effect.material, ...c.material })),
        cb2: uniformBuffer(registers(15, { 4: [ 0, 0, 0, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })),
        cb4: uniformBuffer(lights)
    };
    effect.shippedTextures.forEach((name, i) => { bound[`t${i}`] = c.maps[name] ?? dummies[name]; });
    return bound;
}

/**
 * Our side's CharacterObjectDataPS (cb4): no SH, the interior's ambient (linear) and the lighting settings a new interior
 * hands, linear and 2.2, each source's tint white and its strength 1, the settings on, the glass clamp on at gain 1, but
 * where given.
 *
 * @param {{ ambient?: number[], incoming?: number[], sun?: number[], localLights?: number[], debug?: number[],
 *   glass?: number[] }} [values] The ambient, the incoming light, the sun's tint and scale, the local lights' tint and
 *   gain, the switch and the glass clamp and gain, four values each.
 * @returns {GPUBuffer} cb4.
 */
export function characterObjectData({ ambient = [ 0, 0, 0, 0 ], incoming = [ 0, 2.2, 0, 0 ], sun = [ 1, 1, 1, 1 ], localLights = [ 1, 1, 1, 1 ], debug = [ 1, 0, 0, 0 ], glass = [ 1, 1, 0, 0 ] } = {})
{
    return uniformBuffer(registers(24, { 7: ambient, 8: incoming, 9: sun, 10: localLights, 11: [ 1, 1, 1, 1 ], 12: [ 1, 1, 1, 1 ], 13: debug, 14: glass }));
}

/**
 * Our side's resources: the sun along the shipped light's direction with its colour, unshadowed, sun scale 1; no
 * tile lights; ambient, environment map and SH 0; SSAO 1; fog 0 and gamma 1.
 *
 * @param {SkinTechnique} ours One of our techniques.
 * @param {SkinCase} c The case; c.ours overrides our side's material, c.oursCull its cull direction and c.sunDirection
 *   its sun.
 * @returns {object} The resources by name.
 */
export function oursResources(ours, c)
{
    return {
        "pixel:cb0": uniformBuffer(localConstants(ours, ours.pixel, { ...effect.material, ...c.material, ...c.ours, CharacterSpaceSceneData: [ c.oursCull ?? c.cull, 0, 1, 0 ] })),
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ ...(c.sunDirection ?? direction(c.light)), 0 ], 13: [ ...LIGHT_COLOR, 0 ], 14: [ 0, 0, 0, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        "pixel:cb4": characterObjectData(),
        EveSpaceSceneShadowMap: dummies.one,
        SSAOMap: dummies.one,
        ...c.maps
    };
}

/**
 * Compares two colour targets over the pixels both cover.
 *
 * @param {Float32Array} a The shipped side's colour.
 * @param {Float32Array} b Our side's colour.
 * @param {boolean[]} [only] The pixels to compare; all by default.
 * @returns {SkinComparison} The comparison.
 */
function compare(a, b, only)
{
    const r = { cases: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0 };
    for (let p = 0; p < W * H; p++)
    {
        if (only && !only[p]) continue;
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

let shipped;
let ours;
const pipelines = {};

/**
 * Reads the shipped container and builds the device, both sides' programs and the record pipelines.
 *
 * @param {SkinSpaceEffect} given The effect.
 * @returns {Promise<SkinSpace>} The skip, or both sides' techniques and the pipelines.
 */
export async function setup(given)
{
    const resources = await clientResources();
    if (resources.skip) return { skip: resources.skip };
    effect = given;
    shipped = translateShipped(await resources.Read(effect.shipped), effect.shipped);
    ours = compileOurs(effect.path, effect.source);
    device = await getDevice();
    nearest = device.createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    comparison = device.createSampler({ compare: "greater" });
    dummies.zero = solid([ 0, 0, 0, 0 ]);
    dummies.one = solid([ 1, 1, 1, 1 ]);
    dummies.noise = solid([ 0.3, 0.3, 0.3, 0.3 ]);
    dummies.uint = texture("r32uint", 1, 1, new Uint32Array([ 0 ]), 4);
    dummies.cube = texture("rgba32float", 1, 1, new Float32Array(24), 16, { layers: 6, dimension: "cube" });
    dummies.array = texture("r32float", 1, 1, new Float32Array([ 0 ]), 4, { layers: 1, dimension: "2d-array" });
    dummies.depth = device.createTexture({ size: [ 1, 1 ], format: "depth32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT }).createView();

    const lit = shipped.get(effect.lit).pixel;
    const tapped = effect.tapShipped ? effect.tapShipped(lit) : tapGlow(lit, effect.glowRegister);
    pipelines.shippedTap = await pipeline(RECORD_SHIPPED_VS, tapped, { records: true });
    pipelines.oursTap = await pipeline(recordOursVS(ours.get("Tap").pixel), ours.get("Tap").pixel, { records: true });
    // Every shipped pass and ours of the same name: shippedMain and oursMain, shippedShadow and oursShadow, and a later
    // pass n as shippedMain/n and oursMain/n; and our Depth, where we have one.
    for (const [ name, pass ] of shipped)
    {
        pipelines[`shipped${name}`] = await pipeline(RECORD_SHIPPED_VS, pass.pixel, { records: true });
        const own = ours.get(name).pixel;
        pipelines[`ours${name}`] = await pipeline(recordOursVS(own), own, { records: true, targets: targetsOf(own) });
    }
    if (ours.has("Depth")) pipelines.oursDepth = await pipeline(recordOursVS(ours.get("Depth").pixel), ours.get("Depth").pixel, { records: true });
    return { skip: false, shipped, ours, pipelines };
}

/**
 * How many colour targets one of our pixel stages writes.
 *
 * @param {string} pixel Our pixel WGSL.
 * @returns {number} The targets.
 */
function targetsOf(pixel)
{
    return /struct FragmentOutput\s*\{([^}]*)\}/u.exec(pixel)[1].match(/@location/gu).length;
}

/**
 * Draws one case through the tapped shipped stage and our tap.
 *
 * @param {SkinCase} c The case: light, cull, maps, records, material, and our side's overrides.
 * @returns {Promise<{ all: SkinComparison, nan: SkinComparison, a: Float32Array, b: Float32Array }>} The comparison,
 *   over all pixels and over the CE-284 pixels, and both colours.
 */
export async function drawLit(c)
{
    const [ a ] = await draw(pipelines.shippedTap, shippedResources(shipped.get(effect.lit), c), { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), c), { records: c.records });
    return { all: compare(a, b), nan: compare(a, b, c.nanNormal), a, b };
}

/**
 * A lit case.
 *
 * @param {number} seed The seed.
 * @param {{ light?: SkinLight, cull?: number, material?: Object<string, number[]>, specular?: boolean }} [options] The
 *   light, cull direction, material overrides and whether SpecularMap has colour.
 * @returns {SkinCase} The case.
 */
export function litCase(seed, { light = LIGHTS[0], cull = 1, material = {}, specular = true } = {})
{
    const { maps, nanNormal } = effect.makeMaps(seed, { specular });
    return { light, cull, material, maps, nanNormal, records: makeRecords(seed, direction(light)) };
}

// ---------------------------------------------------------------- vertex stages on a skinned grid
const GRID = 12;
const JOINTS = [ 3, 17, 40, 68 ];

/**
 * A skinned grid: per vertex the position, four weights, four joint indices, two texture coordinates, normal,
 * tangent and binormal, in the shipped stage's input order (also ours), 24 floats.
 *
 * @returns {{ buffer: GPUBuffer, count: number }} The triangles.
 */
export function makeGrid()
{
    const vertex = (i, j) =>
    {
        const u = i / GRID, v = j / GRID, x = u * 2 - 1, y = v * 2 - 1;
        const w = [ 0.1 + u, 0.1 + v, 0.3, 0.2 ];
        const s = w.reduce((a, b) => a + b, 0);
        return { p: [ x, y, 0.3 * Math.sin(2.1 * x) * Math.cos(1.3 * y) ], w: w.map(k => k / s), uv0: [ u, v ], uv1: [ v, 1 - u ],
            n: [ 0.2 * x, -0.1 * y, 1 ], t: [ 1, 0.1 * y, -0.2 ], b: [ 0.05, 1, 0.1 * x ] };
    };
    const triangles = [];
    for (let j = 0; j < GRID; j++)
    {
        for (let i = 0; i < GRID; i++)
        {
            for (const [ di, dj ] of [ [ 0, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 0 ], [ 1, 1 ], [ 0, 1 ] ]) triangles.push(vertex(i + di, j + dj));
        }
    }
    const data = new ArrayBuffer(triangles.length * 96);
    const floats = new Float32Array(data), uints = new Uint32Array(data);
    triangles.forEach((g, k) =>
    {
        const o = k * 24;
        floats.set([ ...g.p, ...g.w ], o);
        uints.set(JOINTS, o + 7);
        floats.set([ ...g.uv0, ...g.n, ...g.t, ...g.b, ...g.uv1 ], o + 11);
    });
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return { buffer, count: triangles.length };
}

/** The skinned grid's vertex buffer layout. */
export const GRID_LAYOUT = [ { arrayStride: 96, attributes: [
    { shaderLocation: 0, offset: 0, format: "float32x3" }, { shaderLocation: 1, offset: 12, format: "float32x4" },
    { shaderLocation: 2, offset: 28, format: "uint32x4" }, { shaderLocation: 3, offset: 44, format: "float32x2" },
    { shaderLocation: 4, offset: 52, format: "float32x3" }, { shaderLocation: 5, offset: 64, format: "float32x3" },
    { shaderLocation: 6, offset: 76, format: "float32x3" }, { shaderLocation: 7, offset: 88, format: "float32x2" } ] } ];

/**
 * The scene's matrices as registers, through runtime math in Carbon's row-vector layout: a camera, the object's world
 * transform, and four joints. A matrix a shader reads column-major, as mul( v, M ), is stored transposed; the skinned
 * world matrix holds Carbon's rows, as Tr2PerObjectDataSkinned writes it.
 *
 * @returns {SkinSceneRegisters} The register rows.
 */
export function sceneRegisters()
{
    const view = mat4.lookAtCarbon(mat4.create(), [ 0.3, 0.25, 2.6 ], [ 0, 0, 0 ], [ 0, 1, 0 ]);
    const projection = mat4.perspectiveFovCarbon(mat4.create(), 0.9, W / H, 0.5, 50);
    const viewProjection = mat4.multiply(mat4.create(), projection, view);
    const inverseView = mat4.invert(mat4.create(), view);
    const world = mat4.fromRotationTranslationScale(mat4.create(), quat.setAxisAngle(quat.create(), norm([ 0.3, 1, 0.2 ]), 0.4), [ 0.1, -0.05, 0.2 ], [ 1.1, 0.9, 1.05 ]);
    const columns = m => [ 0, 1, 2, 3 ].map(c => [ m[c], m[4 + c], m[8 + c], m[12 + c] ]);
    const rows = m => [ 0, 1, 2, 3 ].map(r => Array.from(m.subarray(r * 4, r * 4 + 4)));
    const joints = {};
    JOINTS.forEach((index, k) =>
    {
        const joint = mat4.fromRotationTranslationScale(mat4.create(), quat.setAxisAngle(quat.create(), norm([ k, 1, 0.5 ]), 0.2 * (k + 1)), [ 0.05 * k, -0.03 * k, 0.02 ], [ 1 + 0.05 * k, 1, 1 - 0.04 * k ]);
        columns(joint).slice(0, 3).forEach((row, i) => { joints[index * 3 + i] = row; });
    });
    return { viewProjection: columns(viewProjection), inverseView: rows(inverseView), world: rows(world), joints };
}

/**
 * A pixel stage that writes two of a vertex stage's varyings to two targets, a vec3 with w 0.
 *
 * @param {string} inputs The input struct members.
 * @param {[string, string]} names The two members.
 * @returns {string} The WGSL.
 */
export function dumpPS(inputs, names)
{
    const widen = name => (inputs.includes(`${name}: vec3`) ? `vec4<f32>(i.${name}, 0.0)` : `i.${name}`);
    return `struct In { ${inputs} };
struct Out { @location(0) a: vec4<f32>, @location(1) b: vec4<f32> };
@fragment fn main(i: In) -> Out { var o: Out; o.a = ${widen(names[0])}; o.b = ${widen(names[1])}; return o; }`;
}

/** The shipped vertex stage's varyings, as dumpPS inputs. */
export const SHIPPED_VARYINGS = "@location(1) uv: vec4<f32>, @location(2) n: vec4<f32>, @location(3) t: vec4<f32>, @location(4) b: vec4<f32>, @location(5) e: vec4<f32>, @location(6) p: vec4<f32>";
/** Our vertex stage's varyings, as dumpPS inputs. */
export const OURS_VARYINGS = "@location(0) uv: vec4<f32>, @location(1) n: vec3<f32>, @location(2) t: vec3<f32>, @location(3) b: vec3<f32>, @location(4) e: vec4<f32>, @location(5) p: vec3<f32>";
