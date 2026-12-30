import assert from "node:assert/strict";
import test from "node:test";

import { CjsWebgpuRenderContextAL } from "../../../npm/dist/trinityal/webgpu/internal.js";
import { CjsWebgpuDevice } from "../../../npm/dist/trinityal/webgpu/index.js";
import { Tr2RenderStateSetup } from "@carbonenginejs/resources/shader";
import { PixelFormat, RenderState, Tr2CpuUsage, Tr2GpuUsage, ShaderType, Topology } from "../../../npm/dist/trinityal/consts/index.js";
import { writeBackendBlock } from "@carbonenginejs/resources/format";
import { Tr2BufferAL, Tr2BitmapDimensions, Tr2BufferDescriptionAL } from "../../../npm/dist/trinityal/index.js";
import { ALResult, Failed, Tr2ShaderProgramAL } from "../../../npm/dist/trinityal/index.js";
import { CONST_PAGE_SIZE } from "../../../npm/dist/trinityal/webgpu/core/CjsWebgpuConstantArena.js";
import { g_statistics } from "../../../npm/dist/blue/index.js";
import { recordContextEvents } from "../../support/webgpuEvents.js";

// A draw verb resolves its pipeline from BOUND STATE, inside the verb, the way
// Metal's EmitRenderPipelineState (MetalWorkQueue.mm:1595-1747) and DX12's
// SetAllState (Tr2RenderContextDx12.cpp:810-878) do. Nothing here hands the
// backend a batch, a material or a package: it binds verbs and draws.

const SHADER_STAGE = Object.freeze({ VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
const BUFFER_USAGE = Object.freeze({ UNIFORM: 16, COPY_DST: 32, VERTEX: 64, INDEX: 128, STORAGE: 256 });
const TEXTURE_USAGE = Object.freeze({ TEXTURE_BINDING: 4, COPY_DST: 2, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 });
const VERTEX_WGSL = "@vertex fn main() -> @builtin(position) vec4f { return vec4f(0); }";
const FRAGMENT_WGSL = "@fragment fn main() -> @location(0) vec4f { return vec4f(1); }";

/** The device half, faked at exactly the seams a draw touches. */
function composed()
{
  const log = [];
  const viewports = [];
  const pipelines = [];
  const pass = {
    setPipeline: pipeline => log.push(`setPipeline:${pipeline.id}`),
    setBindGroup: (index, group, offsets) => log.push(`setBindGroup:${index}:${group.id}:${(offsets ?? []).join("/")}`),
    setViewport: (...args) => viewports.push(args),
    setVertexBuffer: (slot, buffer, offset) => log.push(`setVertexBuffer:${slot}:${buffer}:${offset}`),
    setIndexBuffer: (buffer, format, offset) => log.push(`setIndexBuffer:${buffer}:${format}:${offset}`),
    drawIndexed: (...args) => log.push(`drawIndexed:${args.join(",")}`),
    draw: (...args) => log.push(`draw:${args.join(",")}`),
    drawIndirect: (buffer, offset) => log.push(`drawIndirect:${buffer}:${offset}`),
    dispatchWorkgroups: (...args) => log.push("dispatch:" + args.join(",")),
    drawIndexedIndirect: (buffer, offset) => log.push(`drawIndexedIndirect:${buffer}:${offset}`),
    end: () => log.push("pass.end")
  };
  const bindGroups = [];
  const created = { buffers: [], textures: [], samplers: [], writes: [] };
  const device = {
    features: new Set(),
    lost: new Promise(() => {}),
    createShaderModule: descriptor => ({ kind: "module", label: descriptor.label }),
    // WebGPU's default per-stage limits (the spec's supported-limits table).
    limits: { maxTextureDimension2D: 8192, maxTextureDimension3D: 2048, maxSampledTexturesPerShaderStage: 16, maxSamplersPerShaderStage: 16, maxStorageTexturesPerShaderStage: 4, maxStorageBuffersPerShaderStage: 8, maxUniformBuffersPerShaderStage: 12 },
    createBindGroupLayout: descriptor => ({ kind: "bind-group-layout", descriptor }),
    createPipelineLayout: descriptor => ({ kind: "pipeline-layout", descriptor }),
    createBindGroup(descriptor)
    {
      const group = { id: bindGroups.length + 1, descriptor };

      bindGroups.push(group);

      return group;
    },
    createBuffer(descriptor)
    {
      const buffer = { kind: "buffer", descriptor, destroy() {} };

      created.buffers.push(descriptor);

      return buffer;
    },
    createTexture(descriptor)
    {
      created.textures.push(descriptor);

      return { kind: "texture", descriptor, destroy() {}, createView: view => ({ kind: "view", dimension: view.dimension, baseMipLevel: view.baseMipLevel }) };
    },
    createSampler(descriptor)
    {
      created.samplers.push(descriptor);

      return { kind: "sampler", descriptor };
    },
    queue: { writeBuffer(buffer, offset) { created.writes.push([ buffer.descriptor.label, offset ]); }, submit() {}, onSubmittedWorkDone: () => Promise.resolve() },
    createRenderPipeline(descriptor)
    {
      const pipeline = { id: pipelines.length + 1, descriptor };

      pipelines.push(pipeline);

      return pipeline;
    },
    createComputePipeline: descriptor => ({ id: "compute", descriptor }),
    createCommandEncoder: () => ({ beginRenderPass: () => pass, beginComputePass: () => pass, finish: () => "command-buffer" }),
    pushErrorScope() {},
    popErrorScope() { return Promise.resolve(null); }
  };
  const webgpu = new CjsWebgpuDevice({ device, shaderStage: SHADER_STAGE, bufferUsage: BUFFER_USAGE, textureUsage: TEXTURE_USAGE });
  const al = new CjsWebgpuRenderContextAL({
    webgpu,
    dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
    renderTarget: {
      AcquireFrame: () => ({ id: "frame" }),
      CreateRenderPassDescriptor: () => ({ label: "descriptor" }),
      GetWidth: () => 1280,
      GetHeight: () => 720,
      GetFormat: () => "bgra8unorm",
      GetDepthFormat: () => "depth24plus",
      GetSampleCount: () => 1
    }
  });

  al.CreateDevice();
  al.BeginScene();
  al.log = recordContextEvents(al);

  return { al, log, viewports, pipelines, bindGroups, created };
}

/** A linked program; `block` puts bind-group declarations on both stages. */
function programFor(al, { block = null, fragment = true } = {})
{
  const signature = {
    registers: block ? [{registerType:36, registerIndex:3}, {registerType:1, registerIndex:3}] : [],
    pipelineInputs: [ { usage: 0, usageIndex: 0, registerIndex: 0 } ],
    backendBlock: block ? { bytes: block, size: block.byteLength } : null
  };
  const stages = [ al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v.wgsl") ];

  if (fragment) stages.push(al.CreateShader(ShaderType.PIXEL_SHADER, FRAGMENT_WGSL, signature, "f.wgsl"));

  return al.CreateShaderProgram(stages);
}

function deviceBuffer(name, al)
{
  const value = al.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 64,
    Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.WRITE));
  assert.ok(value && value.IsValid());
  value.TrinityALImpl_GetObject().GetDeviceBuffer = () => name;
  return value;
}

function deviceTexture(id, al)
{
  const value = al.CreateTexture(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM),
    { gpuUsage: Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE });
  assert.ok(value && value.IsValid());
  value.TrinityALImpl_GetObject().GetDeviceTextureView = dimension => ({ kind: "view", dimension, id });
  return value;
}

/** Carbon's SubmitGeometry sequence against a complete state. */
function bindGeometry(al, program)
{
  al.SetTopology(Topology.TOP_TRIANGLES);
  al.SetVertexLayout(al.CreateVertexLayout([
    { usage: 0, usageIndex: 0, type: "Float32", elementCount: 3, offset: 0, stream: 0 }
  ]));
  al.SetStreamSource(0, deviceBuffer("vb", al), 0, 12);
  al.SetIndices__Stride(deviceBuffer("ib", al), 2);
  al.SetShaderProgram(program);
  al.SetRenderStates(Tr2RenderStateSetup.fromKeyValues([]));
}

test("a draw resolves a pipeline from bound state once, and the next draw reuses it", () =>
{
  const { al, log, pipelines } = composed();
  const program = programFor(al);

  bindGeometry(al, program);

  assert.equal(al.DrawIndexedInstanced(36, 1, 0, 0, 0), ALResult.S_OK);
  assert.equal(al.DrawIndexedInstanced(36, 1, 0, 0, 0), ALResult.S_OK);
  assert.equal(al._pipelineFailure, null);

  const events = al.log.drain();

  // Metal opens the encoder before it asks whether it can draw
  // (MetalWorkQueue.mm:2922-2944), so the pass opens first.
  assert.deepEqual(events.map(event => event.type), [ "open", "pipeline", "draw", "draw" ]);
  assert.equal(events[1].created, true);
  assert.equal(pipelines.length, 1, "two draws, one pipeline");
  assert.equal(al.IsPipelineDirty(), false, "resolving clears the dirty flag, as SetAllState does (cpp:870)");

  // The encoder is told each thing once; the second draw repeats only the draw.
  assert.deepEqual(log, [
    "setPipeline:1",
    "setVertexBuffer:0:vb:0",
    "setIndexBuffer:ib:uint16:0",
    "drawIndexed:36,1,0,0,0",
    "drawIndexed:36,1,0,0,0"
  ]);

  // The descriptor is the bound state: the program's layout and modules, the
  // declaration matched to the program's inputs at the stream's stride, and
  // the bound target's format.
  const descriptor = pipelines[0].descriptor;

  assert.equal(descriptor.layout, program.TrinityALImpl_GetObject().GetPipelineLayout());
  assert.equal(descriptor.vertex.module, program.TrinityALImpl_GetObject().GetModuleFor(ShaderType.VERTEX_SHADER));
  assert.equal(descriptor.vertex.entryPoint, "main");
  assert.deepEqual(descriptor.vertex.buffers, [
    { arrayStride: 12, stepMode: "vertex", attributes: [ { shaderLocation: 0, offset: 0, format: "float32x3" } ] }
  ]);
  assert.equal(descriptor.fragment.module, program.TrinityALImpl_GetObject().GetModuleFor(ShaderType.PIXEL_SHADER));
  assert.deepEqual(descriptor.fragment.targets.map(target => target.format), [ "bgra8unorm" ]);
  assert.equal(descriptor.primitive.topology, "triangle-list");
  assert.equal(descriptor.depthStencil.format, "depth24plus");
});

test("SetViewport reaches the pass at the draw, as Metal's work queue applies it", () =>
{
  // Tr2RenderContextMetal.mm:1180-1186 hands the viewport to the work queue,
  // which sets it on the encoder before the draw. It used to be stored and
  // never applied, so a shadow cascade drew over the whole atlas.
  const { al, viewports } = composed();

  bindGeometry(al, programFor(al));
  al.SetViewport({ x: 640, y: 0, width: 320, height: 360, minZ: 0, maxZ: 1 });
  al.DrawIndexedInstanced(36, 1);

  assert.deepEqual(viewports.at(-1), [ 640, 0, 320, 360, 0, 1 ]);
});

test("a state change dirties the pipeline and the next draw resolves a second one", () =>
{
  const { al, pipelines } = composed();

  bindGeometry(al, programFor(al));
  al.DrawIndexedInstanced(36, 1);

  assert.equal(al.SetTopology(Topology.TOP_LINES), ALResult.S_OK);
  assert.equal(al.IsPipelineDirty(), true);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(pipelines.length, 2);
  assert.equal(pipelines[1].descriptor.primitive.topology, "line-list");

  // Back to the first state: the cache answers, nothing is created.
  al.SetTopology(Topology.TOP_TRIANGLES);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(pipelines.length, 2);
  assert.equal(al.log.drain().filter(event => event.type === "pipeline").map(event => event.created).join(","), "true,true,false");
});

test("read-only depth dirties the pipeline and the next draw writes no depth", () =>
{
  // Carbon's Metal backend (Tr2RenderContextMetal.mm:720, :962): the depth
  // write state is ZWRITEENABLE and not read-only.
  const { al, pipelines } = composed();

  bindGeometry(al, programFor(al));
  al.SetRenderStates(Tr2RenderStateSetup.fromKeyValues([ RenderState.RS_ZWRITEENABLE, 1 ]));
  al.DrawIndexedInstanced(36, 1);
  assert.equal(pipelines[0].descriptor.depthStencil.depthWriteEnabled, true);

  al.SetReadOnlyDepth(true);
  assert.equal(al.IsPipelineDirty(), true);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(pipelines.length, 2);
  assert.equal(pipelines[1].descriptor.depthStencil.depthWriteEnabled, false);

  // Back to writable depth: the first pipeline is found again.
  al.SetReadOnlyDepth(false);
  assert.equal(al.IsPipelineDirty(), true);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(pipelines.length, 2);
  assert.equal(al.log.drain().filter(event => event.type === "pipeline").map(event => event.created).join(","), "true,true,false");
});

test("a forced hash collision still resolves each state to its own pipeline", () =>
{
  // Carbon's lookup compares the description on a hash hit (operator==,
  // PsoDescription.cpp:68-71). Every state is forced to one hash here, so only
  // the block compare can tell them apart.
  const { al, pipelines } = composed();
  const description = al.GetPsoDescription();
  const updateHash = description.UpdateHash;

  description.UpdateHash = function () { updateHash.call(this); this.hash = 7; return 7; };

  bindGeometry(al, programFor(al));
  al.DrawIndexedInstanced(36, 1);
  al.SetTopology(Topology.TOP_LINES);
  al.DrawIndexedInstanced(36, 1);

  assert.equal(pipelines.length, 2, "one bucket, two entries");
  assert.equal(pipelines[1].descriptor.primitive.topology, "line-list");

  al.SetTopology(Topology.TOP_TRIANGLES);
  al.DrawIndexedInstanced(36, 1);
  al.SetTopology(Topology.TOP_LINES);
  al.DrawIndexedInstanced(36, 1);

  assert.equal(pipelines.length, 2, "both found again in the shared bucket");
  assert.deepEqual(al.log.drain().filter(event => event.type === "pipeline").map(event => event.created), [ true, true, false, false ]);
  assert.equal(al._pipelines.get(7).length, 2);
});

test("a redundant setter leaves the pipeline clean", () =>
{
  // Carbon's setters compare before dirtying (Tr2RenderContextDx12.cpp:315-345).
  const { al } = composed();
  const setup = Tr2RenderStateSetup.fromKeyValues([]);

  bindGeometry(al, programFor(al));
  al.SetRenderStates(setup, { invertedDepthTest: false, invertedCullMode: false, wireframe: false });
  al.DrawIndexedInstanced(36, 1);

  al.SetTopology(Topology.TOP_TRIANGLES);
  al.SetRenderStates(setup, { invertedDepthTest: false, invertedCullMode: false, wireframe: false });
  assert.equal(al.IsPipelineDirty(), false, "same topology, same setup, equal overrides in a fresh record");

  // Negative control: a changed override does dirty it.
  al.SetRenderStates(setup, { invertedDepthTest: true, invertedCullMode: false, wireframe: false });
  assert.equal(al.IsPipelineDirty(), true);
});

test("a cache hit builds no vertex layouts, and a second setup with the same states hits", () =>
{
  const { al, pipelines } = composed();
  let builds = 0;
  const build = al.BuildVertexBufferLayouts;

  al.BuildVertexBufferLayouts = function () { builds += 1; return build.call(this); };

  bindGeometry(al, programFor(al));
  al.DrawIndexedInstanced(36, 1);

  // A different setup object with the same content is the same pipeline.
  al.SetRenderStates(Tr2RenderStateSetup.fromKeyValues([]));
  assert.equal(al.IsPipelineDirty(), true, "a new setup object dirties");
  al.DrawIndexedInstanced(36, 1);

  assert.equal(pipelines.length, 1);
  assert.equal(builds, 1, "built on the miss only");
});

test("a hit restores the dummy vertex stream slot its pipeline was built with", () =>
{
  const { al } = composed();
  const signature = {
    registers: [],
    pipelineInputs: [
      { usage: 0, usageIndex: 0, registerIndex: 0, type: 0 },
      { usage: 5, usageIndex: 0, registerIndex: 1, type: 0 }
    ],
    backendBlock: null
  };
  const withDummy = al.CreateShaderProgram([
    al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v.wgsl"),
    al.CreateShader(ShaderType.PIXEL_SHADER, FRAGMENT_WGSL, signature, "f.wgsl")
  ]);
  const plain = programFor(al);

  bindGeometry(al, withDummy);
  al.DrawIndexedInstanced(36, 1);
  al.SetShaderProgram(plain);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(al._dummyVertexStream, null, "the plain program's pipeline has no dummy stream");

  al.SetShaderProgram(withDummy);
  al.DrawIndexedInstanced(36, 1);

  // The encoder binds the dummy at this slot (EmitRenderEncoderState); the
  // work queue drops the rebind here because the pass still holds it.
  assert.equal(al._dummyVertexStream, 1);
  assert.equal(al._pipelineFailure, null);
});

test("a hit binds the streams of the pipeline it found, not of the last miss", () =>
{
  // The reported patterned hull (54daec1f): one program drawn from a mesh
  // with its UVs interleaved on stream 0 and one with them on stream 1. A hit
  // kept the last miss's buffer layouts, so the stream-1 pipeline drew with
  // slot 1 unset and WebGPU invalidated the command buffer.
  const { al, pipelines } = composed();
  const signature = {
    registers: [],
    pipelineInputs: [
      { usage: 0, usageIndex: 0, registerIndex: 0, type: 0 },
      { usage: 5, usageIndex: 0, registerIndex: 1, type: 0 }
    ],
    backendBlock: null
  };
  const program = al.CreateShaderProgram([
    al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v.wgsl"),
    al.CreateShader(ShaderType.PIXEL_SHADER, FRAGMENT_WGSL, signature, "f.wgsl")
  ]);
  const interleaved = al.CreateVertexLayout([
    { usage: 0, usageIndex: 0, type: "Float32", elementCount: 3, offset: 0, stream: 0 },
    { usage: 5, usageIndex: 0, type: "Float32", elementCount: 2, offset: 12, stream: 0 }
  ]);
  const split = al.CreateVertexLayout([
    { usage: 0, usageIndex: 0, type: "Float32", elementCount: 3, offset: 0, stream: 0 },
    { usage: 5, usageIndex: 0, type: "Float32", elementCount: 2, offset: 0, stream: 1 }
  ]);
  const drawWith = (layout) =>
  {
    al.SetVertexLayout(layout);
    assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK, al._pipelineFailure ?? "drew");
    return al.GetPsoDescription().vertexBufferLayouts.filter(Boolean).length;
  };

  al.SetTopology(Topology.TOP_TRIANGLES);
  al.SetStreamSource(0, deviceBuffer("vb0", al), 0, 20);
  al.SetStreamSource(1, deviceBuffer("vb1", al), 0, 8);
  al.SetIndices__Stride(deviceBuffer("ib", al), 2);
  al.SetShaderProgram(program);
  al.SetRenderStates(Tr2RenderStateSetup.fromKeyValues([]));

  assert.equal(drawWith(interleaved), 1, "miss: one stream");
  assert.equal(drawWith(split), 2, "miss: two streams");
  assert.equal(drawWith(interleaved), 1, "hit: the interleaved pipeline's one stream");
  assert.equal(drawWith(split), 2, "hit: the split pipeline's two streams, slot 1 included");
  assert.equal(pipelines.length, 2);
});

test("the indirect draws resolve state like a draw and read their arguments from the buffer", () =>
{
  // Metal's DrawInstancedIndirect / DrawIndexedInstancedIndirect
  // (Tr2RenderContextMetal.mm:487-521): the same resource check as a draw,
  // then the work queue's indirect DrawPrimitives / DrawIndexedPrimitives.
  const { al, log, pipelines } = composed();
  const args = deviceBuffer("args", al);

  bindGeometry(al, programFor(al));

  assert.equal(al.DrawInstancedIndirect(args, 16), ALResult.S_OK, al._pipelineFailure ?? "drew");
  assert.equal(al.DrawIndexedInstancedIndirect(args, 32), ALResult.S_OK, al._pipelineFailure ?? "drew");

  assert.equal(pipelines.length, 1, "one pipeline, resolved as for a direct draw");
  assert.ok(log.includes("drawIndirect:args:16"), log.join(" | "));
  assert.ok(log.includes("setIndexBuffer:ib:uint16:0"), "the indexed form binds the index buffer");
  assert.ok(log.includes("drawIndexedIndirect:args:32"), log.join(" | "));

  // Negative control: an invalid argument buffer draws nothing.
  const before = log.length;
  assert.equal(al.DrawInstancedIndirect(new Tr2BufferAL(), 0), ALResult.E_INVALIDARG);
  assert.equal(log.length, before);
});

test("each draw counts primitives, vertices and a draw call; an indirect draw counts only the draw call", () =>
{
  // Metal's direct draws count all three (Tr2RenderContextMetal.mm:448-450, :471-473); its indirect draws count a
  // draw call only (:493, :514), since their counts are in the GPU's buffer.
  const { al } = composed();
  const args = deviceBuffer("args", al);
  const [ primitives, vertices, draws ] = [ "primitiveCount", "vertexCount", "sceneDrawcallCount" ].map(name => g_statistics.Find(`Trinity/AL/${name}`));

  bindGeometry(al, programFor(al));
  g_statistics.Update();
  assert.equal(al.DrawInstanced(6, 2), ALResult.S_OK);
  assert.equal(al.DrawIndexedInstanced(3, 1), ALResult.S_OK);
  assert.equal(al.DrawInstancedIndirect(args, 16), ALResult.S_OK);
  assert.equal(al.DrawIndexedInstancedIndirect(args, 32), ALResult.S_OK);
  g_statistics.Update();

  assert.deepEqual([ primitives.value, vertices.value, draws.value ], [ 4 + 1, 12 + 3, 4 ]);
});

test("a non-indexed draw binds no index buffer and draws vertices", () =>
{
  const { al, log } = composed();

  bindGeometry(al, programFor(al));
  assert.equal(al.DrawPrimitive(0, 2), ALResult.S_OK);
  assert.deepEqual(log, [ "setPipeline:1", "setVertexBuffer:0:vb:0", "draw:6,1,0,0" ]);
});

test("a program without a pixel stage resolves a depth-only pipeline", () =>
{
  const { al, pipelines } = composed();

  bindGeometry(al, programFor(al, { fragment: false }));
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal("fragment" in pipelines[0].descriptor, false, "WebGPU spells depth-only by omitting the fragment stage");
});

const GROUPED_BLOCK = () => writeBackendBlock({
  bindGroups: [ { group: 0, bindings: [
    {
      group: 0, binding: 0, resourceKind: "uniform-buffer", registerSpace: 0, registerIndex: 0,
      visibility: [ "vertex", "fragment" ], type: "array<vec4<f32>, 4>", generatedSymbol: "cb0"
    },
    {
      group: 0, binding: 1, resourceKind: "sampled-resource", registerSpace: 0, registerIndex: 3,
      visibility: [ "fragment" ], type: "texture_2d<f32>", generatedSymbol: "t3"
    },
    {
      group: 0, binding: 2, resourceKind: "sampler", registerSpace: 0, registerIndex: 3,
      visibility: [ "fragment" ], type: "sampler", generatedSymbol: "s3"
    }
  ] } ],
  transforms: []
});

test("a program that declares bind groups draws with the bound constant buffer and direct resource entries", async () =>
{
  const { al, log, pipelines, bindGroups, created } = composed();
  const program = programFor(al, { block: GROUPED_BLOCK() });

  // b0 travels SetConstants, as Carbon's constant buffers do; the texture and
  // sampler are set directly at their registers.
  const constants = al.CreateConstantBuffer(64);
  const sampler = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  const texture = deviceTexture("diffuse", al);

  bindGeometry(al, program);
  constants.Lock(al).data.set([ 1, 2, 3 ]);
  constants.Unlock(al);
  al.SetConstants(constants, ShaderType.VERTEX_SHADER, 0);
  al.SetSampler(ShaderType.PIXEL_SHADER, 3, sampler);
  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 3, texture);

  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(pipelines.length, 1);
  assert.equal(bindGroups.length, 1, "one bind group for two draws of the same state");
  assert.equal(created.buffers.filter(buffer => buffer.usage & BUFFER_USAGE.UNIFORM).length, 1, "the arena's one page; no null buffer was needed");
  assert.equal(created.buffers.find(buffer => buffer.usage & BUFFER_USAGE.UNIFORM).label, "Constant buffer page 0");

  // Metal's arena: the bind is the PAGE, the region is a dynamic offset.
  const entries = bindGroups[0].descriptor.entries;

  assert.equal(entries.length, 3);
  assert.equal(entries[0].resource.buffer.descriptor.label, "Constant buffer page 0");
  assert.deepEqual([ entries[0].resource.offset, entries[0].resource.size ], [ 0, 64 ]);
  assert.equal(entries[0].resource.buffer.descriptor.usage & 16, 16, "UNIFORM");
  assert.equal(entries[1].resource.id, "diffuse");
  assert.equal(entries[2].resource, sampler.TrinityALImpl_GetObject().GetSampler());
  assert.equal(log.filter(entry => entry === "setBindGroup:0:1:0").length, 1, "bound once for the encoder, at offset 0");
  assert.equal(log.filter(entry => entry.startsWith("drawIndexed")).length, 2);
  const token = constants.TrinityALImpl_GetObject()._token;
  assert.equal(created.writes.length, 0, "staged in the arena; written once, before the frame is submitted");
  assert.equal(token.offset, 0, "locked once, drawn twice: one region");
  assert.equal(constants.TrinityALImpl_GetObject()._token.scene, al.GetRecordingSceneNumber(), "the bind consumed the token");

  // THE PER-OBJECT CASE: lock again and draw again in the same frame. The
  // bytes land in a NEW region, the bind group is the same object, and the
  // encoder is told the new offset - so both draws read their own snapshot.
  constants.Lock(al).data.set([ 4, 5, 6 ]);
  constants.Unlock(al);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(bindGroups.length, 1, "same page, same group");
  assert.equal(token.offset, 256, "two regions, 256 apart");
  assert.equal(log.filter(entry => entry === "setBindGroup:0:1:256").length, 1);

  // A different constant buffer at the same register: still the page, a
  // third region.
  const other = al.CreateConstantBuffer(64);

  al.SetConstants(other, ShaderType.VERTEX_SHADER, 0);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(bindGroups.length, 1);
  assert.equal(other.TrinityALImpl_GetObject()._token.offset, 512);

  // A new scene resets the arena. IT ALSO UNBINDS THE GEOMETRY, as Carbon's
  // EndScene does (`Tr2RenderContextMetal.mm:869-873`), so frame two rebinds
  // before it can draw - a draw straight after BeginScene has no program.
  await al.EndScene();
  assert.deepEqual(created.writes, [ [ "Constant buffer page 0", 0 ] ], "the frame's regions: one write of the page, at the submit");
  al.BeginScene();
  assert.ok(Failed(al.DrawIndexedInstanced(36, 1)), "nothing is bound yet");

  bindGeometry(al, program);
  al.SetConstants(other, ShaderType.VERTEX_SHADER, 0);
  al.SetSampler(ShaderType.PIXEL_SHADER, 3, sampler);
  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 3, texture);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(other.TrinityALImpl_GetObject()._token.offset, 0, "frame two starts at offset zero");
});

test("a constant buffer larger than its slot uploads only the bytes the slot binds", () =>
{
  const { al, bindGroups } = composed();
  const program = programFor(al, { block: GROUPED_BLOCK() });

  // A shared per-object buffer grown to a bigger payload than this program's 64-byte b0 reads.
  const constants = al.CreateConstantBuffer(6912);
  const sampler = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  const texture = deviceTexture("diffuse", al);
  const shadow = constants.Lock(al).data;
  for (let i = 0; i < shadow.length; i++) shadow[i] = i & 0xff;
  constants.Unlock(al);

  bindGeometry(al, program);
  al.SetConstants(constants, ShaderType.VERTEX_SHADER, 0);
  al.SetSampler(ShaderType.PIXEL_SHADER, 3, sampler);
  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 3, texture);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);

  const arena = al._Arena();
  const token = constants.TrinityALImpl_GetObject()._token;
  assert.deepEqual([ token.offset, token.size ], [ 0, 256 ], "one 256-byte region, not the shadow's 6,912 bytes");
  assert.equal(arena._dirtyEnd[0], 64, "staged the 64 bytes the slot binds");
  assert.deepEqual([ ...arena._staging[0].subarray(0, 64) ], [ ...shadow.subarray(0, 64) ], "the shadow's leading bytes");
  assert.deepEqual([ bindGroups[0].descriptor.entries[0].resource.offset, bindGroups[0].descriptor.entries[0].resource.size ], [ 0, 64 ]);

  // Locked again and drawn: the next region follows the first 256-byte one.
  constants.Lock(al);
  constants.Unlock(al);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(token.offset, 256);
});

test("slots nothing filled take dummies, as Metal's Create fills them", () =>
{
  const { al, bindGroups, created } = composed();
  const program = programFor(al, { block: GROUPED_BLOCK() });

  // No constant buffer bound, no shader resources bound: DX12's null CB and
  // Metal's dummy texture and sampler.
  bindGeometry(al, program);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);

  const entries = bindGroups[0].descriptor.entries;

  assert.equal(created.buffers.filter(buffer => buffer.usage & BUFFER_USAGE.UNIFORM).length, 1, "a null uniform buffer, and no arena page was needed");
  assert.equal(created.buffers.find(buffer => buffer.usage & BUFFER_USAGE.UNIFORM).size, 64, "sized to the layout's minBindingSize");
  assert.equal(entries[0].resource.buffer.kind, "buffer");
  assert.deepEqual([ entries[0].resource.offset, entries[0].resource.size ], [ 0, 64 ]);
  assert.equal(created.textures.length, 1, "a 1x1 dummy texture");
  assert.equal(entries[1].resource.dimension, "2d");
  assert.equal(created.samplers.length, 1, "a default sampler");

  const pixel = ShaderType.PIXEL_SHADER;
  const texture = deviceTexture("previous-program", al);
  const retained = texture._texture;
  const sampler = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  assert.equal(al.SetSrv__TextureAL(pixel, 3, texture), ALResult.S_OK);
  assert.equal(al.SetSampler(pixel, 3, sampler), ALResult.S_OK);
  texture.Destroy();
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(retained.owners, 1, "the selected program's batch retains the texture");
  const populated = bindGroups.at(-1).descriptor.entries;
  assert.equal(populated[1].resource.id, "previous-program");
  assert.equal(populated[2].resource, sampler.TrinityALImpl_GetObject().GetSampler());

  const next = programFor(al, { block: GROUPED_BLOCK() });
  assert.equal(al.SetShaderProgram(next), ALResult.S_OK);
  assert.equal(retained.owners, 0, "selecting a different program releases the previous batch");
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  const nextEntries = bindGroups.at(-1).descriptor.entries;
  assert.equal(nextEntries[1].resource, entries[1].resource, "the next program sees the dummy texture");
  assert.equal(nextEntries[2].resource, entries[2].resource, "the next program sees the dummy sampler");
  sampler.Destroy();
});

test("direct WebGPU bindings use the current program and retain only the committed batch", () =>
{
  const { al, bindGroups, created } = composed();
  const program = programFor(al, { block: GROUPED_BLOCK() });
  const pixel = ShaderType.PIXEL_SHADER;
  const stale = deviceTexture("before-program", al);
  assert.equal(al.SetSrv__TextureAL(pixel, 3, stale), ALResult.S_OK);
  assert.equal(al.SetSrvHeapView(pixel, 3), ALResult.E_INVALIDCALL, "dx11 refuses every heap view");
  assert.equal(stale._texture.owners, 1, "no resource is retained without a selected program");
  stale.Destroy();

  bindGeometry(al, program);
  const texture = deviceTexture("first-direct", al);
  const retained = texture._texture;
  const sampler = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  assert.equal(al.SetSrv__TextureAL(pixel, 3, texture), ALResult.S_OK);
  assert.equal(al.SetSampler(pixel, 3, sampler), ALResult.S_OK);
  texture.Destroy();
  assert.equal(retained.owners, 1, "the context has its own handle value");
  assert.equal(al.SetSrvHeapView(pixel, 3), ALResult.E_INVALIDCALL);
  assert.equal(al.SetSrv__TextureAL(pixel, 100, null), ALResult.E_INVALIDARG);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(bindGroups.length, 1, "an unchanged program and batch reuse the group");
  assert.equal(bindGroups[0].descriptor.entries[1].resource.id, "first-direct");
  assert.equal(bindGroups[0].descriptor.entries[2].resource, sampler.TrinityALImpl_GetObject().GetSampler());

  const replacement = deviceTexture("second-direct", al);
  assert.equal(al.SetSrv__TextureAL(pixel, 3, replacement), ALResult.S_OK);
  assert.equal(retained.owners, 0, "first write after a draw releases the previous batch");
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(bindGroups.at(-1).descriptor.entries[1].resource.id, "second-direct");
  assert.notEqual(bindGroups.at(-1).descriptor.entries[2].resource, sampler.TrinityALImpl_GetObject().GetSampler());
  assert.equal(replacement._texture.owners, 2);
  assert.equal(al.ResetResourceBindings(), ALResult.S_OK);
  assert.equal(replacement._texture.owners, 1);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(bindGroups.at(-1).descriptor.entries[1].resource.dimension, "2d");
  assert.equal(bindGroups.at(-1).descriptor.entries[1].resource.id, undefined);
  assert.ok(created.textures.length > 0);
  replacement.Destroy();
  sampler.Destroy();
});

test("a WebGPU heap view request returns E_INVALIDCALL and leaves the committed batch bound", () =>
{
  const { al, bindGroups } = composed();
  const program = programFor(al, { block: GROUPED_BLOCK() });
  const texture = deviceTexture("bound-before-heap", al);
  const pixel = ShaderType.PIXEL_SHADER;
  bindGeometry(al, program);
  assert.equal(al.SetSrv__TextureAL(pixel, 3, texture), ALResult.S_OK);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(bindGroups.at(-1).descriptor.entries[1].resource.id, "bound-before-heap");

  const groupCount = bindGroups.length;

  // Tr2RenderContextDx11.cpp:1970-1986: every heap view call returns E_INVALIDCALL and touches no binding.
  assert.equal(al.SetSrvHeapView(pixel, 3), ALResult.E_INVALIDCALL);
  assert.equal(al.SetSrvHeapView(pixel, 31), ALResult.E_INVALIDCALL);
  assert.equal(al.SetUavHeapView(pixel, 3), ALResult.E_INVALIDCALL);
  assert.equal(al.SetSamplerHeapView(pixel, 3), ALResult.E_INVALIDCALL);
  assert.equal(texture._texture.owners, 2, "the committed batch still retains the texture");
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(bindGroups.length, groupCount, "the unchanged batch reuses its group");
  assert.equal(bindGroups.at(-1).descriptor.entries[1].resource.id, "bound-before-heap");
  texture.Destroy();
});

test("direct compute UAV writes bind distinct mips and substitute a dummy for a writable alias", () =>
{
  const { al, bindGroups, log } = composed();
  const compute = ShaderType.COMPUTE_SHADER;
  const bindings = [ 0, 1, 2 ].map(registerIndex => ({
    group: 0, binding: registerIndex, resourceKind: "storage-resource", registerSpace: 0, registerIndex,
    visibility: [ "compute" ], type: "texture_storage_2d<r32float, write>", generatedSymbol: "u" + registerIndex
  }));
  const bytes = writeBackendBlock({ bindGroups: [ { group: 0, bindings } ], transforms: [] });
  const registers = bindings.map(({ registerIndex }) => ({ registerType: 64, registerIndex }));
  const shader = al.CreateShader(compute, "@compute @workgroup_size(1) fn main() {}",
    { registers, backendBlock: { bytes, size: bytes.byteLength } }, "direct storage fixture");
  const program = al.CreateShaderProgram([ shader ]);
  const texture = al.CreateTexture(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(64, 64, 7, PixelFormat.PIXEL_FORMAT_R32_FLOAT),
    { gpuUsage: Tr2GpuUsage.UNORDERED_ACCESS });
  assert.ok(texture.IsValid());
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);

  assert.equal(al.SetUav__TextureAL(compute, 0, texture, 6), ALResult.S_OK);
  assert.equal(al.SetUav__TextureAL(compute, 1, texture, 6), ALResult.S_OK);
  assert.equal(al.RunComputeShader(1, 1, 1), ALResult.S_OK);
  const alias = bindGroups.at(-1).descriptor.entries;
  assert.equal(alias[0].resource.baseMipLevel, 6);
  assert.equal(alias[1].resource.baseMipLevel, undefined);
  assert.notEqual(alias[1].resource, alias[2].resource, "writable dummy views must be distinct");

  assert.equal(al.SetUav__TextureAL(compute, 0, texture, 6), ALResult.S_OK);
  assert.equal(al.SetUav__TextureAL(compute, 1, texture, 5), ALResult.S_OK);
  assert.equal(al.RunComputeShader(1, 1, 1), ALResult.S_OK);
  const distinct = bindGroups.at(-1).descriptor.entries;
  assert.equal(distinct[0].resource, alias[0].resource);
  assert.equal(distinct[1].resource.baseMipLevel, 5);
  assert.equal(log.filter(entry => entry === "dispatch:1,1,1").length, 2);
  const pipelineIndex = log.indexOf("setPipeline:compute");
  assert.ok(pipelineIndex >= 0 && pipelineIndex < log.findIndex(entry => entry.startsWith("setBindGroup:")));
  al.ResetResourceBindings();
  texture.Destroy();
  program.Destroy();
  shader.Destroy();
});

test("what the vertex half cannot say refuses the draw and names the gap", () =>
{
  const { al, log } = composed();
  const program = programFor(al);

  // No stream bound: the layout's stream has no stride.
  al.SetTopology(Topology.TOP_TRIANGLES);
  al.SetVertexLayout(al.CreateVertexLayout([ { usage: 0, usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ]));
  al.SetIndices__Stride(deviceBuffer("ib", al), 2);
  al.SetShaderProgram(program);
  al.SetRenderStates(Tr2RenderStateSetup.fromKeyValues([]));

  assert.ok(Failed(al.DrawIndexedInstanced(36, 1)));
  assert.match(al._pipelineFailure, /stride for vertex stream 0/);

  // A valid AL value whose implementation has no device buffer must refuse.
  al.SetStreamSource(0, deviceBuffer(null, al), 0, 12);
  assert.ok(Failed(al.DrawIndexedInstanced(36, 1)));
  assert.match(al._pipelineFailure, /device buffer on vertex stream 0/);

  // An index stride WebGPU has no format for.
  al.SetStreamSource(0, deviceBuffer("vb", al), 0, 12);
  al.SetIndices__Stride(deviceBuffer("ib", al), 3);
  assert.ok(Failed(al.DrawIndexedInstanced(36, 1)));
  assert.match(al._pipelineFailure, /index format for a 3-byte stride/);

  // A declaration whose element type this backend cannot name: WebGPU has no
  // three-component 8-bit format. (FLOAT32_3 is Carbon's own DataType name and
  // IS nameable - float32x3.)
  al.SetIndices__Stride(deviceBuffer("ib", al), 2);
  al.SetVertexLayout(al.CreateVertexLayout([ { usage: 0, usageIndex: 0, type: "UBYTE_3", offset: 0 } ]));
  assert.ok(Failed(al.DrawIndexedInstanced(36, 1)));
  assert.match(al._pipelineFailure, /vertex format for stream 0/);

  assert.equal(log.length, 0, "no refusal reached the encoder");
});

test("an unlinked program draws nothing", () =>
{
  const { al, log } = composed();

  bindGeometry(al, new Tr2ShaderProgramAL());
  assert.ok(Failed(al.DrawIndexedInstanced(36, 1)));
  assert.equal(log.length, 0, "nothing reached the encoder");
});

test("releasing device resources drops the resolved pipelines", () =>
{
  const { al, pipelines } = composed();

  bindGeometry(al, programFor(al));
  al.DrawIndexedInstanced(36, 1);
  al.ReleaseDeviceResources();
  al.ResetRenderTargets();

  assert.equal(al.IsPipelineDirty(), true);
  al.DrawIndexedInstanced(36, 1);
  assert.equal(pipelines.length, 2, "the same state resolves afresh after a release");
});

test("a pixel stage reports the colour locations its WGSL writes", () =>
{
  const { al } = composed();
  const signature = { registers: [], pipelineInputs: [], backendBlock: null };
  const outputs = source => al.CreateShader(ShaderType.PIXEL_SHADER, source, signature, "f.wgsl").TrinityALImpl_GetObject().GetOutputs();

  // Our lowering's struct (SV_TargetN -> @location(N)), and a direct return.
  assert.deepEqual(outputs("struct FragmentOutput\n{\n    @location(1) output1: vec2<f32>,\n    @location(0) output0: vec4<f32>,\n};\n@fragment fn main() -> FragmentOutput { var output: FragmentOutput; return output; }"), [ 0, 1 ]);
  assert.deepEqual(outputs(FRAGMENT_WGSL), [ 0 ]);

  // A depth-only stage writes no colour location.
  assert.deepEqual(outputs("struct FragmentOutput\n{\n    @builtin(frag_depth) depth: f32,\n};\n@fragment fn main() -> FragmentOutput { var output: FragmentOutput; return output; }"), []);

  // And the program answers for its pixel stage, or null without one.
  assert.deepEqual(programFor(al).TrinityALImpl_GetObject().GetFragmentOutputs(), [ 0 ]);
  assert.equal(programFor(al, { fragment: false }).TrinityALImpl_GetObject().GetFragmentOutputs(), null);
});

test("inputs the mesh lacks read a constant dummy stream, as Metal's do", () =>
{
  // quadv5 declares POSITION0, BLENDINDICES0 (UINT) and TANGENT0; a mesh with
  // only a position used to be refused ("a vertex element for input 6:0, ...").
  // Metal feeds each missing input from one non-stepping dummy stream at offset
  // 0, format by declared type (Tr2VertexLayoutALMetal.mm:145-165).
  const { al, log, pipelines, created } = composed();
  const signature = {
    registers: [],
    pipelineInputs: [
      { usage: 0, usageIndex: 0, registerIndex: 0, type: 0 },
      { usage: 6, usageIndex: 0, registerIndex: 1, type: 2 },
      { usage: 5, usageIndex: 0, registerIndex: 2, type: 0 },
      { usage: 5, usageIndex: 1, registerIndex: 3, type: 1 }
    ],
    backendBlock: null
  };
  const program = al.CreateShaderProgram([
    al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v.wgsl"),
    al.CreateShader(ShaderType.PIXEL_SHADER, FRAGMENT_WGSL, signature, "f.wgsl")
  ]);

  bindGeometry(al, program);

  assert.equal(al.DrawIndexedInstanced(36, 1, 0, 0, 0), ALResult.S_OK, al._pipelineFailure ?? "drew");

  const buffers = pipelines[0].descriptor.vertex.buffers;

  assert.deepEqual(buffers[0].attributes, [ { shaderLocation: 0, offset: 0, format: "float32x3" } ], "the mesh's own stream");
  assert.deepEqual(buffers[1], {
    arrayStride: 0,
    stepMode: "vertex",
    attributes: [
      { shaderLocation: 1, offset: 0, format: "uint8x4" },
      { shaderLocation: 2, offset: 0, format: "float32x4" },
      { shaderLocation: 3, offset: 0, format: "sint8x4" }
    ]
  });

  // The dummy stream is bound at the next slot, to one 16-byte zeroed buffer.
  assert.ok(log.some(entry => /^setVertexBuffer:1:\[object Object\]:0$/u.test(entry)), log.join(" | "));
  assert.equal(created.buffers.filter(descriptor => descriptor.label === "Tr2RenderContextAL dummy vertex stream").length, 1);
  assert.equal(created.buffers.find(descriptor => descriptor.label === "Tr2RenderContextAL dummy vertex stream").size, 16);
});

test("a draw fills the emulated-addressing modes buffer from the bound sampler states", () =>
{
  // WebGPU has no border address mode; the translated shader tests it from
  // cjsAddressModes, which the backend recognises by its symbol and fills per
  // draw. The shader stage used to drop the symbol, so the buffer bound empty
  // and decals kept their clamp-to-edge smear.
  const { al } = composed();
  const block = writeBackendBlock({
    bindGroups: [ { group: 0, bindings: [
      {
        group: 0, binding: 0, resourceKind: "uniform-buffer", registerSpace: 0, registerIndex: 8,
        visibility: [ "fragment" ], type: "array<vec4<f32>, 4>", generatedSymbol: "cjsAddressModes"
      },
      {
        group: 0, binding: 1, resourceKind: "sampled-resource", registerSpace: 0, registerIndex: 3,
        visibility: [ "fragment" ], type: "texture_2d<f32>", generatedSymbol: "t3"
      },
      {
        group: 0, binding: 2, resourceKind: "sampler", registerSpace: 0, registerIndex: 3,
        visibility: [ "fragment" ], type: "sampler", generatedSymbol: "s3"
      }
    ] } ],
    transforms: []
  });
  const program = programFor(al, { block });
  const decal = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 4, addressV: 4, addressW: 3 });
  const texture = deviceTexture("decal", al);

  bindGeometry(al, program);
  al.SetSampler(ShaderType.PIXEL_SHADER, 3, decal);
  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 3, texture);

  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.notEqual(al._addressModes, null, "the backend recognised the buffer");

  const modes = new Float32Array(al._addressModes._shadowCopy.buffer, 0, 16);

  assert.deepEqual([ ...modes.slice(12, 16) ], [ 4, 4, 3, 0 ], "s3: border U and V, clamp W");
  assert.deepEqual([ ...modes.slice(0, 12) ], new Array(12).fill(0), "s0..s2: nothing to emulate");

  // The next draw refills the same buffer from the same arrays; a rebound sampler is what it reads.
  const values = al._addressModeValues;
  assert.ok(values instanceof Float32Array, "the modes are written through an array kept with the buffer");
  const clamp = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 3, addressV: 3, addressW: 3 });
  al.SetSampler(ShaderType.PIXEL_SHADER, 3, clamp);
  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 3, texture);
  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  assert.equal(al._addressModeValues, values, "the modes array is made once with the buffer");
  assert.deepEqual([ ...new Float32Array(al._addressModes._shadowCopy.buffer, 0, 16).slice(12, 16) ], [ 3, 3, 3, 0 ]);
});

test("an invalid instance extent refuses pipeline creation and a repaired next draw succeeds", () =>
{
  const { al, pipelines, log } = composed();
  const signature = { registers: [], pipelineInputs: [
    { usage: 0, usageIndex: 0, registerIndex: 0 },
    { usage: 5, usageIndex: 8, registerIndex: 1 }
  ] };
  const program = al.CreateShaderProgram([
    al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v.wgsl"),
    al.CreateShader(ShaderType.PIXEL_SHADER, FRAGMENT_WGSL, signature, "f.wgsl")
  ]);
  bindGeometry(al, program);
  al.SetVertexLayout(al.CreateVertexLayout([
    { usage: 0, usageIndex: 0, type: "Float32", elementCount: 3, offset: 0, stream: 0 },
    { usage: 5, usageIndex: 8, type: "Float32", elementCount: 2, offset: 32, stream: 1, instanceStepRate: 1 }
  ]));
  al.SetStreamSource(1, deviceBuffer("instances", al), 0, 32);
  assert.ok(Failed(al.DrawIndexedInstanced(6, 2)));
  assert.match(al._pipelineFailure, /stream 1.*offset \(32\).*arrayStride \(32\)/);
  assert.equal(pipelines.length, 0, "invalid descriptor never reaches createRenderPipeline");
  assert.equal(log.some(entry => entry.startsWith("setPipeline:")), false);
  al.SetStreamSource(1, deviceBuffer("instances", al), 0, 40);
  assert.equal(al.DrawIndexedInstanced(6, 2), ALResult.S_OK);
  assert.equal(pipelines.length, 1);
  assert.equal(pipelines[0].descriptor.vertex.buffers[1].arrayStride, 40);
});

test("a group whose inputs did not change reuses its bind group; a changed input or an evicted entry builds one", () =>
{
  // DX12's descriptor cache rebinds only what differs from what is bound (DescriptorStateCacheDx12.cpp:186-221):
  // a draw whose page and resources are the last draw's takes the last draw's group.
  const { al, log, bindGroups } = composed();
  const program = programFor(al, { block: GROUPED_BLOCK() });
  const pixel = ShaderType.PIXEL_SHADER;
  const constants = al.CreateConstantBuffer(64);
  const sampler = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  // A texture's device view is cached per view description, so each texture answers with one view object.
  const stable = id =>
  {
    const texture = deviceTexture(id, al), view = { kind: "view", dimension: "2d", id };
    texture.TrinityALImpl_GetObject().GetDeviceTextureView = () => view;
    return texture;
  };
  const first = stable("first"), second = stable("second");
  const draw = texture =>
  {
    constants.Lock(al).data.set([ 1 ]);
    constants.Unlock(al);
    al.SetConstants(constants, ShaderType.VERTEX_SHADER, 0);
    al.SetSampler(pixel, 3, sampler);
    al.SetSrv__TextureAL(pixel, 3, texture);
    assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  };

  bindGeometry(al, program);
  draw(first);
  draw(first);
  assert.equal(bindGroups.length, 1, "the same inputs: the same group");
  assert.deepEqual(log.filter(entry => entry.startsWith("setBindGroup")), [ "setBindGroup:0:1:0", "setBindGroup:0:1:256" ],
    "each draw still names its own constant region");

  draw(second);
  assert.equal(bindGroups.length, 2, "a changed texture builds a group");
  assert.equal(bindGroups[1].descriptor.entries[1].resource.id, "second");

  draw(first);
  assert.equal(bindGroups.length, 2, "back to the first texture: the cached group, found by its key");

  // An evicted entry is not reused from the last draw's state.
  al._bindGroups.clear();
  draw(first);
  assert.equal(bindGroups.length, 3, "the cache no longer holds it, so it is built again");
  assert.equal(bindGroups[2].descriptor.entries[1].resource.id, "first");
});

test("a sampler-only change builds a group, and so does a constant region on a new arena page", () =>
{
  // The cache keys a group on what it binds (DescriptorStateCacheDx12.cpp:186-221): another sampler is another input, and
  // a uniform slot whose region moves to the next arena page binds that page's buffer.
  const { al, bindGroups } = composed();
  const program = programFor(al, { block: GROUPED_BLOCK() });
  const pixel = ShaderType.PIXEL_SHADER;
  const constants = al.CreateConstantBuffer(64);
  const linear = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  const point = al.CreateSamplerState({ minFilter: 1, magFilter: 1, mipFilter: 1, addressU: 1, addressV: 1, addressW: 1 });
  const texture = deviceTexture("texture", al), view = { kind: "view", dimension: "2d", id: "texture" };
  texture.TrinityALImpl_GetObject().GetDeviceTextureView = () => view;
  const draw = sampler =>
  {
    constants.Lock(al).data.set([ 1 ]);
    constants.Unlock(al);
    al.SetConstants(constants, ShaderType.VERTEX_SHADER, 0);
    al.SetSampler(pixel, 3, sampler);
    al.SetSrv__TextureAL(pixel, 3, texture);
    assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
  };

  bindGeometry(al, program);
  draw(linear);
  draw(linear);
  assert.equal(bindGroups.length, 1, "the same inputs: the same group");

  draw(point);
  assert.equal(bindGroups.length, 2, "only the sampler changed, and it builds a group");

  // Fill the rest of the arena's page, so the next draw's region opens the next page.
  const arena = al._Arena();
  arena.Allocate(new Uint8Array(4), CONST_PAGE_SIZE - arena._offset);
  draw(point);
  assert.equal(bindGroups.length, 3, "a region on the next page builds a group");
  assert.notEqual(bindGroups[2].descriptor.entries[0].resource.buffer, bindGroups[1].descriptor.entries[0].resource.buffer,
    "the uniform binds the next page's buffer");
});

test("pipeline requests deduplicate by block, including colliding hashes, and never bind during a probe", async () =>
{
  const { al, pipelines } = composed();
  const pending = [];
  al._webgpu.GetDevice().createRenderPipelineAsync = descriptor => new Promise(resolve => pending.push({ descriptor, resolve }));
  const description = al.GetPsoDescription();
  const hash = description.UpdateHash;
  description.UpdateHash = function () { hash.call(this); return 7; };
  bindGeometry(al, programFor(al));
  assert.equal(al.IsPipelineStateLoaded(0), true);
  assert.equal(pending.length, 0);
  assert.equal(al.IsPipelineStateLoaded(2), false);
  assert.equal(al.IsPipelineStateLoaded(2), false);
  al.SetTopology(Topology.TOP_LINES);
  assert.equal(al.IsPipelineStateLoaded(2), false);
  assert.equal(al.GetPendingPipelineCount(), 2);
  assert.equal(pending.length, 2);
  const lines = { id: 9, descriptor: pending[1].descriptor };
  pending[1].resolve(lines);
  await Promise.resolve();
  assert.equal(al.IsPipelineStateLoaded(2), true);
  assert.equal(al.DrawIndexedInstanced(2, 1, 0, 0, 0), ALResult.S_OK);
  assert.equal(al._pipeline, lines);
  al.SetTopology(Topology.TOP_TRIANGLES);
  assert.equal(al.IsPipelineStateLoaded(2), false);
  assert.equal(al.DrawIndexedInstanced(3, 1, 0, 0, 0), ALResult.S_OK, "mandatory draw on a pending key");
  assert.equal(pipelines.length, 1);
  pending[0].resolve({ id: 8 });
  await Promise.resolve();
  assert.equal(al.GetPendingPipelineCount(), 0);
  assert.equal(al._pipeline, pipelines[0]);
  al.SetTopology(Topology.TOP_LINES);
  assert.equal(al.IsPipelineStateLoaded(2), true);
  al.SetTopology(Topology.TOP_TRIANGLES);
  assert.equal(al.IsPipelineStateLoaded(2), true);
  assert.equal(al._pipeline, pipelines[0]);
});

test("failed requests stick until the cache is released, stale completions cannot change a replacement", async () =>
{
  const { al } = composed();
  bindGeometry(al, programFor(al));
  const deferred = [];
  al._webgpu.GetDevice().createRenderPipelineAsync = () => new Promise((resolve, reject) => deferred.push({ resolve, reject }));
  assert.equal(al.IsPipelineStateLoaded(1), false);
  al._ReleasePipelines();
  assert.equal(al.GetPendingPipelineCount(), 0);
  assert.equal(al.IsPipelineStateLoaded(1), false);
  deferred[0].resolve({});
  await Promise.resolve();
  assert.equal(al.GetPendingPipelineCount(), 1);
  deferred[1].reject(new Error("invalid async state"));
  await Promise.resolve();
  assert.equal(al.GetPendingPipelineCount(), 0);
  assert.equal(al.IsPipelineStateLoaded(1), false);
  assert.equal(al.IsPipelineStateLoaded(1), false);
  assert.equal(deferred.length, 2);
  assert.match(al._pipelineFailure, /invalid async state/);
});
