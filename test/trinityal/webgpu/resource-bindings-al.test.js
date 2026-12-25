import { StubTarget, StubBuffer } from "../../support/stubContext.js";
import assert from "node:assert/strict";
import { test } from "node:test";

import { CjsWebgpuDevice } from "../../../npm/dist/trinityal/webgpu/index.js";
import { CjsWebgpuRenderContextAL } from "../../../npm/dist/trinityal/webgpu/internal.js";
import { ALResult, Tr2BitmapDimensions } from "../../../npm/dist/trinityal/index.js";
import { ShaderType, PixelFormat, Tr2GpuUsage } from "../../../npm/dist/trinityal/consts/index.js";
import { writeBackendBlock, writeImmediateConstants } from "../../../npm/dist/resource/format/index.js";

const SHADER_STAGE = Object.freeze({ VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
const BUFFER_USAGE = Object.freeze({ UNIFORM: 16, COPY_DST: 32, VERTEX: 64, INDEX: 128, STORAGE: 256 });
const TEXTURE_USAGE = Object.freeze({ TEXTURE_BINDING: 4, COPY_DST: 2 });
const VERTEX_WGSL = "@vertex fn main() -> @builtin(position) vec4f { return vec4f(0); }";
const FRAGMENT_WGSL = "@fragment fn main() -> @location(0) vec4f { return vec4f(1); }";

function composed()
{
  const created = { buffers: 0, textures: 0, samplers: 0 };
  const device = {
    features: new Set(),
    lost: new Promise(() => {}),
    createShaderModule: descriptor => ({ kind: "module", descriptor }),
    // WebGPU's default per-stage limits (the spec's supported-limits table).
    limits: { maxSampledTexturesPerShaderStage: 16, maxSamplersPerShaderStage: 16, maxStorageTexturesPerShaderStage: 4, maxStorageBuffersPerShaderStage: 8, maxUniformBuffersPerShaderStage: 12 },
    createBindGroupLayout: descriptor => ({ kind: "bind-group-layout", descriptor }),
    createPipelineLayout: descriptor => ({ kind: "pipeline-layout", descriptor }),
    createBuffer(descriptor) { created.buffers += 1; return { kind: "buffer", descriptor, destroy() {} }; },
    createTexture(descriptor)
    {
      created.textures += 1;

      // A GPUTexture's own fields, which the view checks read.
      return {
        kind: "texture", descriptor, dimension: descriptor.dimension ?? "2d", width: descriptor.size.width,
        height: descriptor.size.height ?? 1, depthOrArrayLayers: descriptor.size.depthOrArrayLayers ?? 1, format: descriptor.format,
        createView: view => ({ kind: "view", dimension: view.dimension }),
        destroy() {}
      };
    },
    createSampler(descriptor) { created.samplers += 1; return { kind: "sampler", descriptor }; },
    queue: { writeBuffer() {} },
    pushErrorScope() {},
    popErrorScope() { return Promise.resolve(null); }
  };
  const webgpu = new CjsWebgpuDevice({ device, shaderStage: SHADER_STAGE, bufferUsage: BUFFER_USAGE, textureUsage: TEXTURE_USAGE });
  const al = new CjsWebgpuRenderContextAL({
    webgpu,
    dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
    renderTarget: { GetWidth: () => 1, GetHeight: () => 1, GetFormat: () => "bgra8unorm", GetDepthFormat: () => null, GetSampleCount: () => 1 }
  });

  al.CreateDevice();

  return { al, created };
}

function programWith(al, bindings, registers = null)
{
  const block = writeBackendBlock({ bindGroups: [ { group: 0, bindings } ], transforms: [] });
  const signature = { registers: registers ?? bindings.map(binding => ({ registerType: binding.resourceKind === "sampler" ? 1 : binding.resourceKind === "uniform-buffer" ? 0 : binding.resourceKind === "storage-resource" ? 64 : 32, registerIndex: binding.registerIndex })), pipelineInputs: [], backendBlock: { bytes: block, size: block.byteLength } };

  return al.CreateShaderProgram([
    al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v.wgsl"),
    al.CreateShader(ShaderType.PIXEL_SHADER, FRAGMENT_WGSL, signature, "f.wgsl")
  ]);
}

/**
 * The resolved entry of one binding, by group and binding number: the resolved entries are held by the program's
 * binding index.
 * @param {object} al The AL context.
 * @param {string} key `group:binding`.
 * @returns {object|null|undefined} The entry.
 */
function EntryOf(al, key)
{
  const [ group, binding ] = key.split(":").map(Number);
  const list = al._resourceBindings.GetProgram().GetBindings();
  return al._resourceBindings.GetEntries()[list.findIndex(item => item.group === group && item.binding === binding)];
}

function textureWith(methods)
{
  const value = StubTarget();
  Object.assign(value.TrinityALImpl_GetObject(), methods);
  return value;
}

const BINDINGS = [
  { group: 0, binding: 0, resourceKind: "uniform-buffer", registerSpace: 0, registerIndex: 0, visibility: [ "vertex", "fragment" ], type: "array<vec4<f32>, 2>", generatedSymbol: "cb0" },
  { group: 0, binding: 1, resourceKind: "sampled-resource", registerSpace: 0, registerIndex: 2, visibility: [ "fragment" ], type: "texture_cube<f32>", generatedSymbol: "t2" },
  { group: 0, binding: 2, resourceKind: "sampler", registerSpace: 0, registerIndex: 2, visibility: [ "fragment" ], type: "sampler", generatedSymbol: "s2" },
  { group: 0, binding: 3, resourceKind: "sampled-resource", registerSpace: 0, registerIndex: 5, visibility: [ "vertex" ], type: "StructuredBuffer", structureStride: 64, generatedSymbol: "t5" }
];

test("Direct binding resolves every non-uniform slot against the program, by the stage the binding is visible to", () =>
{
  const { al, created } = composed();
  const program = programWith(al, BINDINGS);
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  const sampler = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 3, addressV: 3, addressW: 3 });
  const bones = StubBuffer();
  bones.TrinityALImpl_GetObject().GetDeviceBuffer = () => ({ kind: "buffer", id: "bones" });

  al.SetSampler(ShaderType.PIXEL_SHADER, 2, sampler);
  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 2, textureWith({ GetDeviceTextureView: (dimension, colorSpace, sampleType) => ({ kind: "view", dimension, colorSpace, sampleType }) }), 1);
  al.SetSrv__BufferAL(ShaderType.VERTEX_SHADER, 5, bones);

  assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);

  const entries = al._resourceBindings.GetEntries();

  assert.deepEqual(entries.map(entry => entry !== null), [ false, true, true, true ], "the uniform slot is bound separately");
  assert.deepEqual(EntryOf(al, "0:1"), { kind: "view", dimension: "cube", colorSpace: 1, sampleType: "float" }, "the view receives the layout's dimension, colour space and filtering requirement");
  assert.equal(EntryOf(al, "0:2"), sampler.TrinityALImpl_GetObject().GetSampler());
  assert.equal(EntryOf(al, "0:3").buffer.id, "bones");
  assert.equal(created.textures, 0, "nothing needed a dummy");
});

test("a shader's own constants are one buffer, filled when its program is made and released with it", () =>
{
  const { al, created } = composed();
  const written = [], destroyed = [], released = [];
  const device = al.GetWebgpu().GetDevice();
  device.createBuffer = descriptor => ({ kind: "buffer", descriptor, destroy() { destroyed.push(descriptor.label); } });
  device.queue.writeBuffer = (buffer, offset, bytes) => written.push([ buffer, offset, Array.from(bytes) ]);
  al.ReleaseLater = release => released.push(release);

  const bindings = [ { group: 0, binding: 0, resourceKind: "sampled-resource", registerSpace: 0, registerIndex: 128, visibility: [ "fragment" ],
    type: "array<vec4<f32>>", structureStride: 16, generatedSymbol: "cjsImmediateConstants" } ];
  const block = writeBackendBlock({ bindGroups: [ { group: 0, bindings } ], transforms: [] });
  const signature = { registers: [], pipelineInputs: [], backendBlock: { bytes: block, size: block.byteLength } };
  const words = Uint32Array.from({ length: 65 * 4 }, (_, index) => index);
  const program = al.CreateShaderProgram([
    al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v.wgsl"),
    al.CreateShader(ShaderType.PIXEL_SHADER, `${FRAGMENT_WGSL}\n${writeImmediateConstants(words)}\n`, signature, "f.wgsl")
  ]);

  assert.equal(written.length, 1, "filled once");
  const [ buffer, offset, data ] = written[0];
  assert.deepEqual([ buffer.descriptor.size, offset, data ], [ 65 * 16, 0, Array.from(words) ]);
  assert.equal(buffer.descriptor.usage & BUFFER_USAGE.STORAGE, BUFFER_USAGE.STORAGE);

  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  for (let frame = 0; frame < 2; frame += 1) assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);
  assert.equal(EntryOf(al, "0:0").buffer, buffer, "bound as it is");
  assert.deepEqual([ written.length, created.buffers ], [ 1, 0 ], "nothing is written again, and no dummy stands in");

  program.Destroy();
  assert.deepEqual(destroyed, [], "a frame that drew with it may not be submitted yet");
  for (const release of released) release();
  assert.deepEqual(destroyed, [ "Tr2ShaderProgramAL.constants" ]);
});

test("a texture is told whether it is the attached depth, and again when that changes within a batch", () =>
{
  const { al } = composed();
  assert.equal(al.SetShaderProgram(programWith(al, BINDINGS)), ALResult.S_OK);
  const asked = [];
  const texture = textureWith({ GetDeviceTextureView: (dimension, colorSpace, sampleType, attached) => { asked.push(attached); return { kind: "view", attached }; } });
  let depth = null;
  al.GetDepthStencil = () => depth;

  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 2, texture);
  al._resourceBindings.Commit(al);
  al._resourceBindings.Commit(al);
  assert.deepEqual(asked, [ false ], "resolved once while nothing changes");

  depth = texture;
  al._resourceBindings.Commit(al);
  assert.deepEqual(asked, [ false, true ], "attached as depth, it is resolved again");
  assert.equal(EntryOf(al, "0:1").attached, true);
  al._resourceBindings.Discard();
  texture.Destroy();
});

test("what the direct batch leaves empty takes a dummy of the slot's kind, and a texture without a device view too", () =>
{
  const { al, created } = composed();
  const program = programWith(al, BINDINGS);
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);

  // An empty AL binding selects the backend fallback while a resource loads.
  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 2, null);

  assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);
  const entries = al._resourceBindings.GetEntries();
  const dummy = EntryOf(al, "0:1");

  assert.equal(EntryOf(al, "0:1").dimension, "cube", "the dummy matches the layout's dimension");
  assert.equal(EntryOf(al, "0:2").kind, "sampler");
  assert.equal(EntryOf(al, "0:3").buffer.kind, "buffer");
  assert.equal(created.textures, 1);
  assert.equal(created.samplers, 1);
  assert.equal(created.buffers, 1, "a null storage buffer");

  let viewRequests = 0;
  const texture = textureWith({ GetDeviceTextureView: () => { viewRequests++; return null; } });
  assert.equal(texture.IsValid(), true);
  assert.equal(al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 2, texture), ALResult.S_OK);
  assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);
  assert.equal(viewRequests, 1);
  assert.equal(EntryOf(al, "0:1"), dummy, "the context reuses the same typed dummy");
  assert.equal(created.textures + created.samplers + created.buffers, 3);
  assert.equal(al.ResetResourceBindings(), ALResult.S_OK);
  texture.Destroy();
});

test("layout bindings absent from the native register map receive typed dummies", () =>
{
  const { al, created } = composed();
  const program = programWith(al, BINDINGS, []);
  const nativeMap = program.GetRegisterMap();
  assert.deepEqual([ nativeMap.srvCount, nativeMap.uavCount, nativeMap.samplerCount ], [ 0, 0, 0 ]);
  assert.equal(program.TrinityALImpl_GetObject().GetBindings().length, BINDINGS.length);

  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);
  const entries = al._resourceBindings.GetEntries();
  assert.equal(EntryOf(al, "0:1").dimension, "cube");
  assert.equal(EntryOf(al, "0:2").kind, "sampler");
  assert.equal(EntryOf(al, "0:3").buffer.kind, "buffer");
  assert.deepEqual(created, { buffers: 1, textures: 1, samplers: 1 });
  assert.ok(al._resourceBindings.GetAddressModes(3, new Float32Array(12)).every(mode => mode === 0));
  al.Destroy();
  program.Destroy();
});

test("a filtered float32 resource fails before direct entries can be published", () =>
{
  const { al } = composed();
  const program = programWith(al, [ { ...BINDINGS[1], type: "texture_2d<f32>" } ]);
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  const texture = al.CreateTexture(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R32_FLOAT), { gpuUsage: Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.RENDER_TARGET });
  assert.equal(texture.IsValid(), true);
  al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 2, texture);
  assert.throws(() => al._resourceBindings.Commit(al), /requires active float32-filterable/);
  assert.equal(al._resourceBindings.GetEntries(), null);
  al.GetWebgpu().GetDevice().features.add("float32-filterable");
  assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);
  al.ResetResourceBindings();
  texture.Destroy();
});


test("WebGPU refuses every heap view with E_INVALIDCALL, as dx11 does", () =>
{
  // Tr2RenderContextDx11.cpp:1970-1985.
  const { al } = composed();
  const heapViews = [ "SetSrvHeapView", "SetUavHeapView", "SetSamplerHeapView" ];
  for (const method of heapViews)
  {
    assert.equal(al[method](ShaderType.PIXEL_SHADER, 2), ALResult.E_INVALIDCALL, method + " without a program");
  }

  const program = programWith(al, BINDINGS);
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  for (const method of heapViews)
  {
    assert.equal(al[method](ShaderType.PIXEL_SHADER, 2), ALResult.E_INVALIDCALL, method + " used register");
    assert.equal(al[method](ShaderType.PIXEL_SHADER, 31), ALResult.E_INVALIDCALL, method + " unused register");
  }
  assert.equal(al._resourceBindings.GetEntries(), null);
});

test("a writable storage view bound twice takes a dummy the second time, and every dummy is its slot's own", () =>
{
  // WebGPU refuses two writable bindings of one subresource in a dispatch;
  // D3D allows them. Carbon binds CORTAO's pack slots past the last mip to
  // the last mip (Tr2SSAO.cpp:659-665): the reported "Writable storage
  // texture binding aliasing ... base mipmap level: 6".
  const { al, created } = composed();
  const storage = registerIndex => ({
    group: 0, binding: registerIndex, resourceKind: "storage-resource", registerSpace: 0, registerIndex,
    visibility: [ "fragment" ], type: "texture_storage_2d<r32float, write>", generatedSymbol: `u${registerIndex}`
  });
  const program = programWith(al, [ storage(0), storage(1), storage(2) ]);
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  const views = new Map();
  const packed = textureWith({
    GetDeviceStorageView(dimension, mip)
    {
      if (!views.has(mip)) views.set(mip, { kind: "view", dimension, mip });
      return views.get(mip);
    }
  });

  al.SetUav__TextureAL(ShaderType.PIXEL_SHADER, 0, packed, 6);
  al.SetUav__TextureAL(ShaderType.PIXEL_SHADER, 1, packed, 6);
  // Slot 2 left empty.

  assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);

  const entries = al._resourceBindings.GetEntries();

  assert.equal(EntryOf(al, "0:0"), views.get(6), "the first binding of the mip keeps it");
  assert.notEqual(EntryOf(al, "0:1"), views.get(6), "the repeat is not bound to it again");
  assert.notEqual(EntryOf(al, "0:2"), EntryOf(al, "0:1"), "two dummies would alias each other");
  assert.equal(created.textures, 2, "a dummy each");

  // Different mips of one texture do not alias.
  al.SetUav__TextureAL(ShaderType.PIXEL_SHADER, 1, packed, 5);
  al.SetUav__TextureAL(ShaderType.PIXEL_SHADER, 0, packed, 6);
  assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);
  assert.equal(EntryOf(al, "0:0"), views.get(6));
  assert.equal(EntryOf(al, "0:1"), views.get(5));
});

test("the direct batch reports its pixel samplers' authored address modes, for the emulated-addressing buffer", () =>
{
  // The shader tests border and mirror-once from a buffer the backend fills
  // per draw from the bound sampler states, one vec4 per sampler register.
  const { al } = composed();
  const program = programWith(al, [
    { group: 0, binding: 0, resourceKind: "sampler", registerSpace: 0, registerIndex: 0, visibility: [ "fragment" ], type: "sampler", generatedSymbol: "s0" },
    { group: 0, binding: 1, resourceKind: "sampler", registerSpace: 0, registerIndex: 2, visibility: [ "fragment" ], type: "sampler", generatedSymbol: "s2" }
  ]);
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  const decal = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 4, addressV: 4, addressW: 3 });

  al.SetSampler(ShaderType.PIXEL_SHADER, 2, decal);

  assert.equal(al._resourceBindings.Commit(al), ALResult.S_OK);
  assert.deepEqual([ ...al._resourceBindings.GetAddressModes(3, new Float32Array(12).fill(9)) ], [
    0, 0, 0, 0,   // s0: nothing bound, nothing to emulate
    0, 0, 0, 0,   // s1: not declared
    4, 4, 3, 0    // s2: border U and V, clamp W
  ]);
});

test("Discard drops the bindings and the program, as EndScene and Destroy ask (Tr2ResourceBindingsMetal.mm:59-66)", () =>
{
  const { al } = composed();
  const program = programWith(al, BINDINGS);
  assert.equal(al.SetShaderProgram(program), ALResult.S_OK);
  const sampler = al.CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 3, addressV: 3, addressW: 3 });
  al.SetSampler(ShaderType.PIXEL_SHADER, 2, sampler);
  const bindings = al._resourceBindings;
  assert.equal(bindings.Commit(al), ALResult.S_OK);
  assert.equal(bindings._records.sampler.filter(slot => slot !== undefined && slot.type !== 0).length, 1);

  bindings.Discard();
  assert.equal(bindings._program, null);
  // The slots stay, emptied as Carbon fills them with Resource() and Sampler() (Tr2ResourceBindingsMetal.mm:23-33).
  const slots = [ ...bindings._records.srv, ...bindings._records.uav, ...bindings._records.sampler ].filter(slot => slot !== undefined);
  assert.ok(slots.length > 0);
  assert.ok(slots.every(slot => slot.type === 0 && !slot.sampler.IsValid() && !slot.texture.IsValid() && !slot.buffer.IsValid()), "every slot is empty");
  assert.equal(bindings._entries, null, "nothing stays committed");
});
