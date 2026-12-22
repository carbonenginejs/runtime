// Run from runtime/ after build:npm: node scripts/perf/webgpu-draws-bench.mjs (env DRAWS, PROGRAMS, MATERIALS, RUN, FRAMES, RUNS, EMIT=1, DAWN=1).
// CPU per frame for CjsWebgpuRenderContextAL draws, on the faked device of render-context-al-draw.test.js (every
// encoder and queue call is recorded, nothing is drawn). A frame: BeginScene, then DRAWS draws over PROGRAMS
// programs, each draw relocking its vertex and pixel per-object constants, with MATERIALS texture sets switched
// every RUN draws; EndScene. Prints the median ms per frame over RUNS_N runs of FRAMES frames, and SHA-256 hashes of
// the encoder log, the bind-group descriptors and the queue writes (offset and bytes), so two builds can be shown to
// emit the same stream.
import { createHash } from "node:crypto";
import { CjsWebgpuRenderContextAL } from "../../npm/dist/trinityal/webgpu/internal.js";
import { CjsWebgpuDevice } from "../../npm/dist/trinityal/webgpu/index.js";
import { Tr2RenderStateSetup } from "../../npm/dist/resource/shader/index.js";
import { PixelFormat, Tr2CpuUsage, Tr2GpuUsage, ShaderType, Topology } from "../../npm/dist/trinityal/consts/index.js";
import { writeBackendBlock } from "../../npm/dist/resource/format/index.js";
import { Tr2BufferDescriptionAL, Tr2BitmapDimensions } from "../../npm/dist/trinityal/index.js";

const DRAWS = +(process.env.DRAWS || 400), PROGRAMS = +(process.env.PROGRAMS || 4), MATERIALS = +(process.env.MATERIALS || 24);
const RUN = +(process.env.RUN || 4), FRAMES = +(process.env.FRAMES || 100), RUNS_N = +(process.env.RUNS || 7);
const SHADER_STAGE = { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
const BUFFER_USAGE = { UNIFORM: 16, COPY_DST: 32, VERTEX: 64, INDEX: 128, STORAGE: 256 };
const TEXTURE_USAGE = { TEXTURE_BINDING: 4, COPY_DST: 2, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
const VERTEX_WGSL = "@vertex fn main() -> @builtin(position) vec4f { return vec4f(0); }";
const FRAGMENT_WGSL = "@fragment fn main() -> @location(0) vec4f { return vec4f(1); }";

let recording = false;
// What each written GPU buffer holds after the recorded frames: the writes applied to a zeroed copy of it.
const images = new Map();
const log = [], writes = [], groups = [];
const ids = new Map();
const id = object => { if (!ids.has(object)) ids.set(object, ids.size + 1); return ids.get(object); };
const pass = {
  setPipeline: p => recording && log.push("P" + id(p)),
  setBindGroup: (i, g, o) => recording && log.push("G" + i + ":" + id(g) + ":" + (o ? Array.from(o).join("/") : "")),
  setViewport: (...a) => recording && log.push("V" + a.join(",")),
  setVertexBuffer: (s, b, o) => recording && log.push("VB" + s + ":" + id(b) + ":" + o),
  setIndexBuffer: (b, f, o) => recording && log.push("IB" + id(b) + ":" + f + ":" + o),
  drawIndexed: (...a) => recording && log.push("D" + a.join(",")),
  draw: (...a) => recording && log.push("d" + a.join(",")),
  drawIndirect() {}, drawIndexedIndirect() {}, dispatchWorkgroups() {}, end() {}
};
const device = {
  features: new Set(), lost: new Promise(() => {}),
  limits: { maxTextureDimension2D: 8192, maxTextureDimension3D: 2048, maxSampledTexturesPerShaderStage: 16, maxSamplersPerShaderStage: 16, maxStorageTexturesPerShaderStage: 4, maxStorageBuffersPerShaderStage: 8, maxUniformBuffersPerShaderStage: 12 },
  createShaderModule: d => ({ kind: "module", label: d.label }),
  createBindGroupLayout: d => ({ kind: "bgl", d }), createPipelineLayout: d => ({ kind: "pl", d }),
  createBindGroup: d => { const g = { d }; if (recording) groups.push(d.entries.map(e => e.binding + "=" + (e.resource.buffer ? "b" + id(e.resource.buffer) + "@" + e.resource.offset + "+" + e.resource.size : "r" + id(e.resource))).join(",")); return g; },
  createBuffer: d => ({ kind: "buffer", d, destroy() {} }),
  createTexture: d => ({ kind: "texture", d, destroy() {}, createView: v => ({ kind: "view", v }) }),
  createSampler: d => ({ kind: "sampler", d }),
  queue: { writeBuffer(buffer, offset, data, dataOffset = 0, size) { if (recording) { const bytes = new Uint8Array(data.buffer ?? data, (data.byteOffset ?? 0) + dataOffset, size ?? data.byteLength - dataOffset); if (!images.has(buffer)) images.set(buffer, new Uint8Array(buffer.d.size)); images.get(buffer).set(bytes, offset); } if (recording) writes.push([ id(buffer), offset, Buffer.from(data.buffer ?? data, (data.byteOffset ?? 0) + dataOffset, size ?? data.byteLength - dataOffset).toString("hex") ]); }, submit() {}, onSubmittedWorkDone: () => Promise.resolve() },
  createRenderPipeline: d => ({ kind: "pipeline", d }), createComputePipeline: d => ({ kind: "compute", d }),
  createCommandEncoder: () => ({ beginRenderPass: () => pass, beginComputePass: () => pass, finish: () => "cb" }),
  pushErrorScope() {}, popErrorScope: () => Promise.resolve(null)
};
// DAWN=1: the constant pages are real Dawn buffers and the queue is Dawn's, so queue.writeBuffer costs what it
// does; encoders stay faked, and each submit is an empty Dawn command buffer.
if (process.env.DAWN)
{
  const { create, globals } = await import("webgpu");
  Object.assign(globalThis, globals);
  const real = await (await create([]).requestAdapter()).requestDevice();
  const fakeQueue = device.queue, fakeCreate = device.createBuffer;
  device.createBuffer = d => d.usage & BUFFER_USAGE.UNIFORM && d.size >= 1 << 20 ? Object.assign(real.createBuffer({ size: d.size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), { d }) : fakeCreate(d);
  device.queue = { writeBuffer(buffer, offset, data, dataOffset = 0, size) { fakeQueue.writeBuffer(buffer, offset, data, dataOffset, size); if (buffer instanceof GPUBuffer) real.queue.writeBuffer(buffer, offset, data, dataOffset, size); },
    submit() { real.queue.submit([ real.createCommandEncoder().finish() ]); }, onSubmittedWorkDone: () => real.queue.onSubmittedWorkDone() };
}
const webgpu = new CjsWebgpuDevice({ device, shaderStage: SHADER_STAGE, bufferUsage: BUFFER_USAGE, textureUsage: TEXTURE_USAGE });
const al = new CjsWebgpuRenderContextAL({
  webgpu, dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
  renderTarget: { AcquireFrame: () => ({ id: "frame" }), CreateRenderPassDescriptor: () => ({ label: "d" }), GetWidth: () => 1280, GetHeight: () => 720, GetFormat: () => "bgra8unorm", GetDepthFormat: () => "depth24plus", GetSampleCount: () => 1 }
});
al.CreateDevice();
// EMIT=1 also times _EmitBindGroups alone (hrtime around each call).
let emitNs = 0n;
if (process.env.EMIT) { const emit = al._EmitBindGroups; al._EmitBindGroups = function () { const t = process.hrtime.bigint(); const r = emit.call(this); emitNs += process.hrtime.bigint() - t; return r; }; }

// Two groups: per-object constants for both stages, then four textures and a sampler.
const block = writeBackendBlock({ bindGroups: [
  { group: 0, bindings: [
    { group: 0, binding: 0, resourceKind: "uniform-buffer", registerSpace: 0, registerIndex: 1, visibility: [ "vertex" ], type: "array<vec4<f32>, 16>", generatedSymbol: "cb1v" },
    { group: 0, binding: 1, resourceKind: "uniform-buffer", registerSpace: 0, registerIndex: 1, visibility: [ "fragment" ], type: "array<vec4<f32>, 8>", generatedSymbol: "cb1p" }
  ] },
  { group: 1, bindings: [
    ...[ 0, 1, 2, 3 ].map(i => ({ group: 1, binding: i, resourceKind: "sampled-resource", registerSpace: 0, registerIndex: i, visibility: [ "fragment" ], type: "texture_2d<f32>", generatedSymbol: "t" + i })),
    { group: 1, binding: 4, resourceKind: "sampler", registerSpace: 0, registerIndex: 0, visibility: [ "fragment" ], type: "sampler", generatedSymbol: "s0" }
  ] }
], transforms: [] });
const signature = { registers: [ ...[ 0, 1, 2, 3 ].map(i => ({ registerType: 36, registerIndex: i })), { registerType: 1, registerIndex: 0 } ], pipelineInputs: [ { usage: 0, usageIndex: 0, registerIndex: 0 } ], backendBlock: { bytes: block, size: block.byteLength } };
const programs = Array.from({ length: PROGRAMS }, (_, p) => al.CreateShaderProgram([
  al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v" + p), al.CreateShader(ShaderType.PIXEL_SHADER, FRAGMENT_WGSL, signature, "f" + p) ]));
const buffer = name => { const b = al.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 64, Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.WRITE)); b.TrinityALImpl_GetObject().GetDeviceBuffer = () => name; return b; };
const vb = buffer("vb"), ib = buffer("ib");
const textures = Array.from({ length: MATERIALS * 4 }, (_, i) => { const t = al.CreateTexture(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), { gpuUsage: Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE }); const view = { kind: "view", i }; t.TrinityALImpl_GetObject().GetDeviceTextureView = () => view; return t; });
const sampler = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
const vsConstants = Array.from({ length: DRAWS }, () => al.CreateConstantBuffer(256));
const psConstants = Array.from({ length: DRAWS }, () => al.CreateConstantBuffer(128));
const layout = al.CreateVertexLayout([ { usage: 0, usageIndex: 0, type: "Float32", elementCount: 3, offset: 0, stream: 0 } ]);
const states = Tr2RenderStateSetup.fromKeyValues([]);

async function frame(f)
{
  al.BeginScene();
  al.SetTopology(Topology.TOP_TRIANGLES);
  al.SetVertexLayout(layout);
  al.SetStreamSource(0, vb, 0, 12);
  al.SetIndices__Stride(ib, 2);
  al.SetRenderStates(states);
  for (let d = 0; d < DRAWS; d++)
  {
    al.SetShaderProgram(programs[Math.floor(d / (DRAWS / PROGRAMS))]);
    const vs = vsConstants[d].Lock(al).data, ps = psConstants[d].Lock(al).data;
    vs[0] = d; vs[1] = f; ps[0] = d * 2; ps[1] = f;
    vsConstants[d].Unlock(al); psConstants[d].Unlock(al);
    al.SetConstants(vsConstants[d], ShaderType.VERTEX_SHADER, 1);
    al.SetConstants(psConstants[d], ShaderType.PIXEL_SHADER, 1);
    const material = Math.floor(d / RUN) % MATERIALS;
    for (let t = 0; t < 4; t++) al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, t, textures[material * 4 + t]);
    al.SetSampler(ShaderType.PIXEL_SHADER, 0, sampler);
    al.DrawIndexedInstanced(36, 1, 0, 0, 0);
  }
  await al.EndScene();
}

recording = true; await frame(0); recording = false;
for (let f = 1; f < 30; f++) await frame(f);
recording = true; await frame(1000); recording = false;
const results = [], emits = [];
for (let r = 0; r < RUNS_N; r++)
{
  emitNs = 0n;
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < FRAMES; f++) await frame(f);
  results.push(Number(process.hrtime.bigint() - t0) / 1e6 / FRAMES);
  emits.push(Number(emitNs) / 1e6 / FRAMES);
}
results.sort((a, b) => a - b); emits.sort((a, b) => a - b);
const sha = x => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
console.log(JSON.stringify({ bench: "webgpu-draws", draws: DRAWS, programs: PROGRAMS, materials: MATERIALS, run: RUN, frames: FRAMES,
  msPerFrameMedian: +results[results.length >> 1].toFixed(3), emitMsPerFrameMedian: +emits[emits.length >> 1].toFixed(3), min: +results[0].toFixed(3), max: +results.at(-1).toFixed(3),
  encoder: log.length, encoderSha: sha(log), groupsCreated: groups.length, groupsSha: sha(groups), writes: writes.length, writesSha: sha(writes), imagesSha: createHash("sha256").update(Buffer.concat([ ...images ].sort((a, b) => id(a[0]) - id(b[0])).map(([, image]) => image))).digest("hex").slice(0, 16) }));
