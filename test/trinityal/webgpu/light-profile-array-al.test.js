import assert from "node:assert/strict";
import { test } from "node:test";

import { CjsWebgpuDevice } from "../../../npm/dist/trinityal/webgpu/index.js";
import { CjsWebgpuRenderContextAL } from "../../../npm/dist/trinityal/webgpu/internal.js";
import { ALResult } from "../../../npm/dist/trinityal/index.js";
import { ShaderType } from "../../../npm/dist/trinityal/consts/index.js";
import { writeBackendBlock } from "@carbonenginejs/resources/format";
import { Tr2TextureArray } from "../../../npm/dist/trinity/index.js";
import { Tr2VariableStore } from "../../../npm/dist/trinity/core/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../npm/dist/trinity/core/context/Tr2RenderContext.js";
import { TriVariableContentType } from "../../../npm/dist/trinity/generated/trinityCore/enums.js";
import { Tr2LightProfileRes } from "../../../npm/dist/trinity/resources/index.js";
import { CjsIESFormat } from "@carbonenginejs/resources/formats/ies";

// The light-profile array on WebGPU, from Tr2TextureArray to a bind group:
// Carbon creates it as one 2D texture of `arraySize` slices with every mip
// (Tr2TextureArray.cpp:146-199), the manager publishes it as LightProfileArray
// (Tr2LightManager.cpp:171), and a texture variable binds its texture as a
// shader resource (TriVariable::SetSrv). With no profile loaded the
// array has no texture, which Carbon binds as an invalid SRV; WebGPU takes the
// zeroed dummy of the layout's dimension.

const SHADER_STAGE = Object.freeze({ VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
const BUFFER_USAGE = Object.freeze({ UNIFORM: 16, COPY_DST: 32, VERTEX: 64, INDEX: 128, STORAGE: 256 });
const TEXTURE_USAGE = Object.freeze({ TEXTURE_BINDING: 4, COPY_DST: 2 });
const VERTEX_WGSL = "@vertex fn main() -> @builtin(position) vec4f { return vec4f(0); }";
const FRAGMENT_WGSL = "@fragment fn main() -> @location(0) vec4f { return vec4f(1); }";

/** The profile binding as the translated quad shaders declare it (t15, `texture_2d_array<f32>`). */
const PROFILE_BINDING = { group: 0, binding: 0, resourceKind: "sampled-resource", registerSpace: 0, registerIndex: 15, visibility: [ "fragment" ], type: "texture_2d_array<f32>", generatedSymbol: "t15" };

function composed()
{
  const calls = { textures: [], writes: [], views: [], bindGroups: [] };
  const device = {
    features: new Set(),
    lost: new Promise(() => {}),
    limits: { maxTextureDimension2D: 8192, maxTextureDimension3D: 2048, maxBufferSize: 268435456, maxSampledTexturesPerShaderStage: 16, maxSamplersPerShaderStage: 16, maxStorageTexturesPerShaderStage: 4, maxStorageBuffersPerShaderStage: 8, maxUniformBuffersPerShaderStage: 12 },
    createShaderModule: descriptor => ({ kind: "module", descriptor }),
    createBindGroupLayout: descriptor => ({ kind: "bind-group-layout", descriptor }),
    createBindGroup(descriptor)
    {
      calls.bindGroups.push(descriptor);
      return { kind: "bind-group", descriptor };
    },
    createPipelineLayout: descriptor => ({ kind: "pipeline-layout", descriptor }),
    createBuffer: descriptor => ({ kind: "buffer", descriptor, destroy() {} }),
    createSampler: descriptor => ({ kind: "sampler", descriptor }),
    createTexture(descriptor)
    {
      calls.textures.push(descriptor);
      return {
        kind: "texture", descriptor, dimension: descriptor.dimension ?? "2d", width: descriptor.size.width,
        height: descriptor.size.height ?? 1, depthOrArrayLayers: descriptor.size.depthOrArrayLayers ?? 1, format: descriptor.format,
        destroy() {},
        createView(view)
        {
          calls.views.push(view);
          return { kind: "view", label: descriptor.label, dimension: view.dimension };
        }
      };
    },
    queue: { writeBuffer() {}, writeTexture(destination, data, layout, size) { calls.writes.push({ destination, size }); } },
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
  return { al, calls };
}

function programWith(al, bindings)
{
  const block = writeBackendBlock({ bindGroups: [ { group: 0, bindings } ], transforms: [] });
  const signature = { registers: bindings.map(binding => ({ registerType: 32, registerIndex: binding.registerIndex })), pipelineInputs: [], backendBlock: { bytes: block, size: block.byteLength } };
  return al.CreateShaderProgram([
    al.CreateShader(ShaderType.VERTEX_SHADER, VERTEX_WGSL, signature, "v.wgsl"),
    al.CreateShader(ShaderType.PIXEL_SHADER, FRAGMENT_WGSL, signature, "f.wgsl")
  ]);
}

/** A baked profile as Carbon's bitmap: 1024x1 R16_FLOAT with the full 11-level chain. */
function profileBitmap(peak)
{
  const numbers = [ 1, 100, 1, 2, 1, 1, 1, 0.2, 0.3, 0.4, 1, 0, 60, 0, 180, 0, peak, 0 ];
  const bytes = new TextEncoder().encode(`IESNA:LM-63-1995\nTILT=NONE\n${numbers.join(" ")}\n`);
  return Tr2LightProfileRes.bitmapFromBake(CjsIESFormat.read(bytes, { emit: "lightProfile" }));
}

/** Resolves the profile SRV through the selected program's per-draw WebGPU bind group. */
function bindThroughVariable(al, context, calls, array)
{
  const store = new Tr2VariableStore();
  store.RegisterVariableInternal("LightProfileArray", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, array);

  const program = programWith(al, [ PROFILE_BINDING ]);
  assert.equal(context.SetShaderProgram(program), ALResult.S_OK);
  store.FindVariable("LightProfileArray").SetSrv(ShaderType.PIXEL_SHADER, 15, 0, context);
  assert.equal(al._EmitBindGroups(), true);
  assert.equal(calls.bindGroups.length, 1);
  const [ entry ] = calls.bindGroups[0].entries;
  assert.equal(entry.binding, PROFILE_BINDING.binding);
  return entry.resource;
}

test("the profile array is one r16float texture of sixteen slices and eleven mips, bound as a 2d-array view", () =>
{
  const { al, calls } = composed();
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  context.SetRenderContextAL(al);
  try
  {
    const array = new Tr2TextureArray();
    assert.equal(array.AddElement(profileBitmap(500)).IsValid(), true);
    assert.equal(array.AddElement(profileBitmap(200)).IsValid(), true);
    array._OnPrepareResources();
    assert.ok(array.GetTexture(), "the device tick made the texture");

    const created = calls.textures.at(-1);
    assert.deepEqual(created.size, { width: 1024, height: 1, depthOrArrayLayers: 16 });
    assert.equal(created.mipLevelCount, 11);
    assert.equal(created.format, "r16float");

    // Every slice is written, the unused ones with the filler (Tr2TextureArray.cpp:185-191).
    assert.equal(calls.writes.length, 16 * 11);
    assert.deepEqual([ ...new Set(calls.writes.map(write => write.destination.origin.z)) ], Array.from({ length: 16 }, (_, layer) => layer));

    const entry = bindThroughVariable(al, context, calls, array);
    assert.equal(entry.dimension, "2d-array");
    assert.doesNotMatch(String(entry.label), /dummy/u, "the array's own texture, not a stand-in");
  }
  finally
  {
    context.SetRenderContextAL(null);
  }
});

test("with no profile loaded the slot takes the zeroed 2d-array dummy", () =>
{
  const { al, calls } = composed();
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  context.SetRenderContextAL(al);
  try
  {
    const array = new Tr2TextureArray();
    array._OnPrepareResources();
    assert.equal(array.GetTexture(), null, "Carbon's invalid m_texture");

    const entry = bindThroughVariable(al, context, calls, array);
    assert.equal(entry.dimension, "2d-array");
    assert.match(String(entry.label), /dummy 2d-array/u);
  }
  finally
  {
    context.SetRenderContextAL(null);
  }
});
