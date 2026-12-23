// Our SSSSSBlur and SSSSSRecombine (custom/managed/space/spaceobject/v5/pbr/global/) against EVE Frontier's shipped
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/pbr/global/sssssblur.sm_depth and sssssrecombine.sm_depth
// (build 3585403), translated to WGSL by the format reader, on Dawn. Each side draws a full-screen quad through its own
// vertex and pixel stages over the same colour, separable specular (with the 0, 1 and 2 alpha marks and values between),
// depth, kernel (Tr2SSSSS's own, Tr2SSSSS.cpp:187-267), local constants and per-frame projection data. Ours under
// SCENE_COLOR_SPACE_LINEAR is Frontier's stage; under SCENE_COLOR_SPACE_SRGB, the default, it is Frontier's between a
// decode of what it reads and an encode of what it writes. Negative controls change one input of ours and must differ.
//
// Game files are never committed: the containers are read from the directory CJS_FRONTIER_SSSSS names, and the file
// skips without it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "../../src/resource/formats/carbonEffect/index.js";
import { CjsWebgpuFormat } from "../../src/resource/formats/webgpu/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { getDevice, releaseDevice } from "./support/dawn.js";

after(releaseDevice);

const W = 64;
const H = 48;
const DIRECTORY = process.env.CJS_FRONTIER_SSSSS ?? "";
const shippedPath = effect => join(DIRECTORY, `dx11-${effect}.sm_depth`);
const skip = DIRECTORY && existsSync(shippedPath("sssssblur")) && existsSync(shippedPath("sssssrecombine"))
  ? false
  : "set CJS_FRONTIER_SSSSS to a folder holding Frontier's dx11-sssssblur.sm_depth and dx11-sssssrecombine.sm_depth";

// ProjectionData (PerFramePS register 20): near 0.1 and far 100.1 from x / y and x / ( y + 1 ), and a vertical field of
// view of one radian in w.
const PROJECTION_DATA = [ -0.1001, -1.001, 1.5, 1.0 ];
// MiscData (register 21): the scene's gamma brightness in w.
const GAMMA_BRIGHTNESS = 0.9;
const LINEAR = [ { name: "SCENE_COLOR_SPACE", value: "SCENE_COLOR_SPACE_LINEAR" } ];
const SRGB = [ { name: "SCENE_COLOR_SPACE", value: "SCENE_COLOR_SPACE_SRGB" } ];

/** Our effect's Main pass, compiled for WebGPU at sm_depth, in one SCENE_COLOR_SPACE. */
function compileOurs(effect, permutation)
{
  const path = `/custom/managed/space/spaceobject/v5/pbr/global/${effect}.fx`;
  const factory = session =>
  {
    const compiler = new CjsFxEffectCompilerWebGPU(session);
    return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
  };
  const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
  const { bytes, messages } = CompileEffectFile(path, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
  assert.deepEqual(messages, []);
  const { effectDescription } = readEffectAnalysis(bytes, { source: path, permutation });
  const stages = effectDescription.techniques[0].passes[0].stageInputs;
  const text = type => new TextDecoder().decode(stages.find(s => s.stageType === type).sourceProgram.bytes);
  return { vertex: text(0), pixel: text(1) };
}

/** The shipped container's Main pass, translated. */
function translateShipped(effect)
{
  const bytes = new Uint8Array(readFileSync(shippedPath(effect)));
  const built = CjsWebgpuFormat.buildEffect(bytes, { source: effect, mode: "selected", selection: { techniqueName: "Main", passIndex: 0, stageNames: [ "vertex", "pixel" ] } });
  const code = name => built.wgsl.shaders.find(s => s.stageName === name).code;
  return { vertex: code("vertex"), pixel: code("pixel") };
}

/** A repeatable value in 0..1 for a pixel and a seed. */
function hash(x, y, seed)
{
  const s = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Tr2SSSSS's kernel for a front scatter colour, as the 400 bytes it uploads: UpdateSubSurfaceFrontScatterData's 17
 * entries (Tr2SSSSS.cpp:187-267), the last 8 slots zero as ours writes them (CE-238).
 */
function kernelBytes(color = [ 1, 1, 1 ])
{
  const falloff = [ 1.0, 0.37, 0.3 ];
  const gaussian = (variance, r) => falloff.map(f => Math.exp(-((r / (0.001 + f)) ** 2) / (2.0 * variance)) / (2.0 * 3.14 * variance));
  const profile = r => [ [ 0.0484, 0.100 ], [ 0.187, 0.118 ], [ 0.567, 0.113 ], [ 1.99, 0.358 ], [ 7.41, 0.078 ] ]
    .reduce((sum, [ v, w ]) => gaussian(v, r).map((g, c) => sum[c] + g * w), [ 0, 0, 0 ]);
  const n = 17, range = 2.0, step = 2.0 * range / (n - 1);
  let kernel = Array.from({ length: n }, (_, i) => { const o = -range + i * step; return [ 0, 0, 0, range * Math.sign(o || 1) * o * o / (range * range) ]; });
  kernel.forEach((k, i) =>
  {
    const w0 = i > 0 ? Math.abs(k[3] - kernel[i - 1][3]) : 0, w1 = i < n - 1 ? Math.abs(k[3] - kernel[i + 1][3]) : 0;
    const t = profile(k[3]);
    for (let c = 0; c < 3; c++) k[c] = t[c] * (w0 + w1) / 2;
  });
  kernel = [ kernel[8], ...kernel.slice(0, 8), ...kernel.slice(9) ];
  const sum = [ 0, 1, 2 ].map(c => kernel.reduce((a, k) => a + k[c], 0));
  kernel.forEach(k => { for (let c = 0; c < 3; c++) k[c] /= sum[c]; });
  for (let c = 0; c < 3; c++) kernel[0][c] = (1 - color[c]) + color[c] * kernel[0][c];
  for (let i = 1; i < n; i++) for (let c = 0; c < 3; c++) kernel[i][c] *= color[c];
  const data = new Float32Array(100);
  kernel.forEach((k, i) => data.set(k, i * 4));
  return new Uint8Array(data.buffer);
}

/** The inputs both sides read: colour (alpha the strength), separable specular (alpha the mark) and depth. */
function maps({ markOverride = null } = {})
{
  const color = new Float32Array(W * H * 4), specular = new Float32Array(W * H * 4), depth = new Float32Array(W * H * 4);
  const marks = [ 2, 2, 2, 1, 0, 1.7, 1.2, 2 ];
  for (let y = 0; y < H; y++)
  {
    for (let x = 0; x < W; x++)
    {
      const i = (y * W + x) * 4;
      color.set([ hash(x, y, 1), hash(x, y, 2), hash(x, y, 3), 0.5 + 0.5 * hash(x, y, 4) ], i);
      const mark = markOverride ?? marks[(Math.floor(x / 8) + Math.floor(y / 8)) % marks.length];
      specular.set([ 0.2 * hash(x, y, 5), 0.2 * hash(x, y, 6), 0.2 * hash(x, y, 7), mark ], i);
      depth[i] = x < W / 2 ? 0.95 + 0.04 * hash(x, y, 8) : 0.6 + 0.3 * (y / H);
    }
  }
  return { color, specular, depth };
}

let device;
let sampler;

/** A W x H rgba32float texture view. */
function texture(data)
{
  const made = device.createTexture({ size: [ W, H ], format: "rgba32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: made }, data, { bytesPerRow: W * 16, rowsPerImage: H }, [ W, H ]);
  return made.createView();
}

/** A buffer of some bytes. */
function buffer(data, usage)
{
  const made = device.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(made, 0, data);
  return made;
}

/** A full-screen quad: POSITION float4 and TEXCOORD0 float2, as Tr2Blitter's screen quad. */
function quad()
{
  const v = [];
  for (const [ x, y ] of [ [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ -1, 1 ], [ 1, -1 ], [ 1, 1 ] ])
  {
    v.push(x, y, 0.5, 1, (x + 1) / 2, (1 - y) / 2);
  }
  return buffer(new Float32Array(v), GPUBufferUsage.VERTEX);
}

/**
 * Draws one side over the inputs and reads its colour back.
 *
 * @param {{ vertex: string, pixel: string }} side The stages.
 * @param {(name: string) => GPUBindingResource} resourceFor The resource for each binding, by its WGSL name.
 * @returns {Promise<Float32Array>} The target.
 */
async function draw(side, resourceFor)
{
  const bindings = [ ...side.pixel.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*var(<[^>]+>)?\s+(\w+)\s*:\s*([^;]+);/gu) ]
    .map(([ , binding, space, name, type ]) => ({ binding: +binding, name, space: space ?? "", type: type.trim() }));
  const layoutOf = b => b.space.includes("uniform") ? { buffer: { type: "uniform" } }
    : b.space.includes("storage") ? { buffer: { type: "read-only-storage" } }
      : /^sampler/u.test(b.type) ? { sampler: { type: "non-filtering" } }
        : { texture: { sampleType: "unfilterable-float" } };
  const group0 = device.createBindGroupLayout({ entries: bindings.map(b => ({ binding: b.binding, visibility: GPUShaderStage.FRAGMENT, ...layoutOf(b) })) });
  device.pushErrorScope("validation");
  const pipeline = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [ group0 ] }),
    vertex: { module: device.createShaderModule({ code: side.vertex }), entryPoint: "main", buffers: [ { arrayStride: 24, attributes: [ { shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x2" } ] } ] },
    fragment: { module: device.createShaderModule({ code: side.pixel }), entryPoint: "main", targets: [ { format: "rgba32float" } ] },
    primitive: { topology: "triangle-list", cullMode: "none" }
  });
  const group = device.createBindGroup({ layout: group0, entries: bindings.map(b =>
  {
    const resource = resourceFor(b.name);
    return { binding: b.binding, resource: resource instanceof GPUBuffer ? { buffer: resource } : resource };
  }) });
  const target = device.createTexture({ size: [ W, H ], format: "rgba32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({ colorAttachments: [ { view: target.createView(), loadOp: "clear", storeOp: "store", clearValue: [ -1, -1, -1, -1 ] } ] });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, group);
  pass.setVertexBuffer(0, quad());
  pass.draw(6);
  pass.end();
  const read = device.createBuffer({ size: W * H * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  encoder.copyTextureToBuffer({ texture: target }, { buffer: read, bytesPerRow: W * 16 }, [ W, H ]);
  device.queue.submit([ encoder.finish() ]);
  const error = await device.popErrorScope();
  assert.equal(error, null, error === null ? "" : error.message);
  await read.mapAsync(GPUMapMode.READ);
  const out = new Float32Array(read.getMappedRange().slice(0));
  read.destroy();
  target.destroy();
  return out;
}

/** The largest absolute and relative differences between two targets. */
function compare(a, b)
{
  let maxAbs = 0, maxRel = 0;
  for (let i = 0; i < a.length; i++)
  {
    const d = Math.abs(a[i] - b[i]);
    maxAbs = Math.max(maxAbs, d);
    maxRel = Math.max(maxRel, d / Math.max(Math.abs(a[i]), 1e-3));
  }
  return { maxAbs, maxRel };
}

/** Per-frame data of `registers` vec4s with ProjectionData at register 20. */
function perFrame(registers)
{
  const data = new Float32Array(registers * 4);
  data.set(PROJECTION_DATA, 20 * 4);
  data[21 * 4 + 3] = GAMMA_BRIGHTNESS;
  return data;
}

let blur;
let recombine;

if (!skip) await setup();

async function setup()
{
  device = await getDevice();
  sampler = device.createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
  blur = { shipped: translateShipped("sssssblur"), ours: compileOurs("sssssblur", LINEAR), oursSRGB: compileOurs("sssssblur", SRGB) };
  recombine = { shipped: translateShipped("sssssrecombine"), ours: compileOurs("sssssrecombine", LINEAR), oursSRGB: compileOurs("sssssrecombine", SRGB) };
}

/** The blur on one side; `local` is SSSDirection and SSSWidth, `inputs` the maps. */
async function drawBlur(side, code, { local, inputs, kernel })
{
  const views = { color: texture(inputs.color), specular: texture(inputs.specular), depth: texture(inputs.depth) };
  const registers = name => +new RegExp(`var<uniform> ${name}\\s*:\\s*array<vec4<f32>, (\\d+)>`, "u").exec(code.pixel)[1];
  const resources = side === "shipped"
    ? { cb0: buffer(new Float32Array(local), GPUBufferUsage.UNIFORM), cb2: buffer(perFrame(registers("cb2")), GPUBufferUsage.UNIFORM), t0: views.color, t1: views.specular, t2: views.depth, t3: buffer(kernel, GPUBufferUsage.STORAGE), s0: sampler, s1: sampler }
    : { cb0: buffer(new Float32Array(local), GPUBufferUsage.UNIFORM), cb2: buffer(perFrame(registers("cb2")), GPUBufferUsage.UNIFORM), BlitCurrent: views.color, SeprableSpecularMap: views.specular, DepthMap: views.depth, SubSurfaceFrontScatterColorBuffer: buffer(kernel, GPUBufferUsage.STORAGE), BlitCurrentSampler: sampler, DepthMapSampler: sampler };
  return draw(code, name => resources[name]);
}

/** The recombine on one side. */
async function drawRecombine(side, code, inputs)
{
  const views = { color: texture(inputs.color), specular: texture(inputs.specular) };
  const cb2 = /var<uniform> cb2\s*:\s*array<vec4<f32>, (\d+)>/u.exec(code.pixel);
  const resources = side === "shipped"
    ? { t0: views.color, t1: views.specular, s0: sampler }
    : { BlitCurrent: views.color, SeprableSpecularMap: views.specular, BlitCurrentSampler: sampler, cb2: cb2 ? buffer(perFrame(+cb2[1]), GPUBufferUsage.UNIFORM) : null };
  return draw(code, name => resources[name]);
}

const LOCAL_X = [ 1, 0, 0.1277, 0 ];
const LOCAL_Y = [ 0, 1, 0.1277, 0 ];

test("our blur matches Frontier's shipped stage along x and along y", { skip }, async t =>
{
  const inputs = maps(), kernel = kernelBytes();
  for (const local of [ LOCAL_X, LOCAL_Y, [ 1, 0, 0.5, 0 ] ])
  {
    const a = await drawBlur("shipped", blur.shipped, { local, inputs, kernel });
    const b = await drawBlur("ours", blur.ours, { local, inputs, kernel });
    const { maxAbs, maxRel } = compare(a, b);
    t.diagnostic(`direction ${local.slice(0, 2)} width ${local[2]}: max abs ${maxAbs}, max rel ${maxRel}`);
    assert.ok(maxRel < 1e-5, `direction ${local.slice(0, 2)} width ${local[2]}: max abs ${maxAbs}, max rel ${maxRel}`);
  }
});

test("our blur passes through every pixel marked under 1.5, and scatters the pixels marked 2, as the shipped stage", { skip }, async () =>
{
  const inputs = maps(), kernel = kernelBytes();
  const out = await drawBlur("ours", blur.ours, { local: LOCAL_X, inputs, kernel });
  let passed = 0, scattered = 0;
  for (let i = 0; i < W * H; i++)
  {
    const same = [ 0, 1, 2, 3 ].every(c => out[i * 4 + c] === inputs.color[i * 4 + c]);
    if (inputs.specular[i * 4 + 3] < 1.5) { assert.ok(same, `pixel ${i}`); passed++; }
    else if (!same) scattered++;
  }
  assert.ok(passed > 0 && scattered > 0, `${passed} passed through, ${scattered} scattered`);
});

test("negative controls: our blur along y, with every pixel marked 2, or with no front scatter, differs from the shipped stage", { skip }, async () =>
{
  const inputs = maps(), kernel = kernelBytes();
  const shipped = await drawBlur("shipped", blur.shipped, { local: LOCAL_X, inputs, kernel });
  const cases = {
    y: await drawBlur("ours", blur.ours, { local: LOCAL_Y, inputs, kernel }),
    marked: await drawBlur("ours", blur.ours, { local: LOCAL_X, inputs: maps({ markOverride: 2 }), kernel }),
    noScatter: await drawBlur("ours", blur.ours, { local: LOCAL_X, inputs, kernel: kernelBytes([ 0, 0, 0 ]) })
  };
  for (const [ name, out ] of Object.entries(cases)) assert.ok(compare(shipped, out).maxAbs > 1e-3, name);
});

test("our recombine matches Frontier's shipped stage, and differs without the specular", { skip }, async () =>
{
  const inputs = maps();
  const a = await drawRecombine("shipped", recombine.shipped, inputs);
  const b = await drawRecombine("ours", recombine.ours, inputs);
  assert.equal(compare(a, b).maxAbs, 0);

  const noSpecular = { ...inputs, specular: new Float32Array(inputs.specular.length) };
  const c = await drawRecombine("ours", recombine.ours, noSpecular);
  assert.ok(compare(a, c).maxAbs > 1e-3, "without the specular");
});

/** Carbon's SRGBToLinear (Utility/TextureViewer.fx:124-132), then the gamma brightness undone: what ours decodes. */
const decode = c => Math.pow(Math.max(c < 0.040449936 ? c / 12.92 : Math.pow(Math.abs((c + 0.055) / 1.055), 2.4), 0), 1 / GAMMA_BRIGHTNESS);

/** The gamma brightness, then the sRGB encode (SpaceObjectOutput.fxh): what ours encodes. */
const encode = l =>
{
  const g = Math.pow(Math.max(l, 1e-35), GAMMA_BRIGHTNESS);
  return g < 0.0031308 ? g * 12.92 : Math.pow(g, 1 / 2.4) * 1.055 - 0.055;
};

/** The maps with the colour's rgb mapped through a function, alpha kept. */
function mapColor(inputs, fn)
{
  const color = inputs.color.map((v, i) => (i % 4 === 3 ? v : fn(v)));
  return { ...inputs, color };
}

test("under SCENE_COLOR_SPACE_SRGB, our blur is the shipped stage between a decode and an encode", { skip }, async t =>
{
  const inputs = maps(), kernel = kernelBytes();
  const decoded = mapColor(inputs, decode);
  for (const local of [ LOCAL_X, LOCAL_Y ])
  {
    const shipped = await drawBlur("shipped", blur.shipped, { local, inputs: decoded, kernel });
    const ours = await drawBlur("ours", blur.oursSRGB, { local, inputs, kernel });
    let maxAbs = 0;
    for (let i = 0; i < W * H; i++)
    {
      const passed = inputs.specular[i * 4 + 3] < 1.5;
      for (let c = 0; c < 3; c++)
      {
        // A passed-through pixel keeps the colour it read; a blurred one is encoded.
        const expected = passed ? inputs.color[i * 4 + c] : encode(shipped[i * 4 + c]);
        maxAbs = Math.max(maxAbs, Math.abs(expected - ours[i * 4 + c]));
      }
    }
    t.diagnostic(`sRGB blur ${local.slice(0, 2)}: max abs ${maxAbs}`);
    assert.ok(maxAbs < 2e-5, `max abs ${maxAbs}`);
  }
});

test("under SCENE_COLOR_SPACE_SRGB, our recombine adds the specular to the decoded colour and encodes it", { skip }, async t =>
{
  const inputs = maps();
  const shipped = await drawRecombine("shipped", recombine.shipped, mapColor(inputs, decode));
  const ours = await drawRecombine("ours", recombine.oursSRGB, inputs);
  let maxAbs = 0;
  for (let i = 0; i < W * H; i++)
  {
    for (let c = 0; c < 3; c++) maxAbs = Math.max(maxAbs, Math.abs(encode(shipped[i * 4 + c]) - ours[i * 4 + c]));
    assert.equal(ours[i * 4 + 3], inputs.color[i * 4 + 3]);
  }
  t.diagnostic(`sRGB recombine: max abs ${maxAbs}`);
  assert.ok(maxAbs < 2e-5, `max abs ${maxAbs}`);
  const linear = await drawRecombine("ours", recombine.ours, inputs);
  assert.ok(compare(linear, ours).maxAbs > 1e-3, "the two spaces differ");
});
