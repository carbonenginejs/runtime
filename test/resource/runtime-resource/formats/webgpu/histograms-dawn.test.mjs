// The dynamic exposure histograms on a real device (Dawn, the `webgpu` package): the shipped dx11 .sm_depth
// createhistograms and mergehistograms (real client files through clientResources), translated as at run time
// (buildEffect, so LocalHistograms takes its R32G32B32A32_UINT view from its parameter name) and read back as the
// runtime reads a package, its layouts decoded from the backend block (CjsWebgpuFormat.read), dispatched as
// Tr2PostProcessRenderer::RenderDynamicExposure dispatches them (Tr2PostProcessRenderer.cpp:1268, :1272), and compared
// bin for bin with a CPU reference read from their DXBC: each pixel's sRGB-decoded luminance, binned by log
// luminance into its 16x16 tile's 64 bins, then the tiles summed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CjsWebgpuFormat } from "../../../../../npm/dist/resource/formats/webgpu/index.js";
import { clientResources } from "../../../../support/clientResources.js";
import { getDevice, releaseDevice } from "../../../../shadercompiler/support/dawn.js";

const client = await clientResources();
const skip = client.skip ?? false;
const POSTPROCESS = "res:/graphics/effect.dx11/managed/space/postprocess/";

test.after(releaseDevice);

// The CPU reference, in single precision as the DXBC computes it.
const f = Math.fround;
const mul = (a, b) => f(a * b), add = (a, b) => f(a + b), div = (a, b) => f(a / b), mad = (a, b, c) => f(a * b + c);

/** createhistograms' decode of a channel: linear below 0.04045, else ((x + 0.055) / 1.055)^2.4. */
function linear(value)
{
  const x = f(value);
  return x < f(0.04044993594288826)
    ? mul(x, f(0.07739938050508499))
    : f(2 ** mul(f(Math.log2(Math.abs(mul(add(x, f(0.055)), f(0.9478673338890076))))), f(2.4000000953674316)));
}

/**
 * The tiles' bins and their sum for a width x height RGBA frame, as createhistograms then mergehistograms count
 * them; the dispatch covers floor(size / 16) + 1 tiles a side, as the renderer allocates them.
 */
function histograms(rgba, width, height, minLog, maxLog)
{
  const tilesX = Math.floor(width / 16) + 1, tilesY = Math.floor(height / 16) + 1;
  const local = new Uint32Array(tilesX * tilesY * 64);
  for (let y = 0; y < height; y++)
  {
    for (let x = 0; x < width; x++)
    {
      const i = (y * width + x) * 4;
      const luminance = f(linear(rgba[i]) * f(0.21250000596046448) + linear(rgba[i + 1]) * f(0.715399980545044) + linear(rgba[i + 2]) * f(0.07209999859333038));
      const log = mad(f(Math.log2(luminance)), f(0.6931471824645996), -f(minLog));
      const bin = Math.min(Math.trunc(mul(Math.max(0, Math.min(1, div(log, add(f(maxLog), -f(minLog))))), 64)), 63);
      local[(Math.floor(y / 16) * tilesX + Math.floor(x / 16)) * 64 + bin]++;
    }
  }
  const merged = new Uint32Array(65);
  for (let i = 0; i < local.length; i++) merged[i % 64] += local[i];
  return { local, merged, tilesX, tilesY };
}

/** A float as half-float bits, rounded to nearest even, and those bits as the float the GPU reads. */
const scratch = new Float32Array(1), scratchBits = new Uint32Array(scratch.buffer);
function toHalf(value)
{
  scratch[0] = value;
  const bits = scratchBits[0], sign = (bits >>> 16) & 0x8000, exponent = ((bits >>> 23) & 0xff) - 112, mantissa = bits & 0x7fffff;
  if (exponent <= 0) return sign;
  const rounded = mantissa + 0xfff + ((mantissa >> 13) & 1);
  return rounded & 0x800000 ? sign | ((exponent + 1) << 10) : sign | (exponent << 10) | (rounded >> 13);
}
function fromHalf(half)
{
  const exponent = (half >> 10) & 31, mantissa = half & 1023;
  return (half & 0x8000 ? -1 : 1) * (exponent === 0 ? mantissa * 2 ** -24 : (1 + mantissa / 1024) * 2 ** (exponent - 15));
}

const WIDTH = 64, HEIGHT = 32, MIN_LOG = -6, MAX_LOG = 4;
const inverseDecode = (luminance) => luminance < 0.0031308 ? luminance * 12.92 : 1.055 * luminance ** (1 / 2.4) - 0.055;
let seed = 12345;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const FRAMES = {
  // 64 grey stripes at the bins' centres across [MIN_LOG, MAX_LOG], 32 pixels each: every bin filled.
  stripes: (x) => Array(3).fill(inverseDecode(Math.exp(MIN_LOG + (x + 0.5) / 64 * (MAX_LOG - MIN_LOG)))),
  random: () => [ random() * 8, random() * 8, random() * 8 ],
  gradient: (x, y) => [ x / 16, y / 8, (x + y) / 24 ],
  constant: () => [ 0.5, 0.5, 0.5 ]
};

/** The compute stage's WGSL and bindings, translated as the runtime translates the shipped effect. */
async function kernel(device, name)
{
  const path = `${POSTPROCESS}${name}.sm_depth`;
  const built = CjsWebgpuFormat.buildEffect(await client.Read(path), { source: path, mode: "all" });
  const effect = CjsWebgpuFormat.read(built.bytes);
  const shader = effect.wgsl.shaders.find((entry) => entry.stageName === "compute");
  const bindings = effect.wgsl.layouts.find((entry) => entry.key === "Main.pass0").bindGroups[0].bindings;
  const layout = device.createBindGroupLayout({ entries: bindings.map((binding) => ({
    binding: binding.binding, visibility: GPUShaderStage.COMPUTE, ...(binding.buffer ? { buffer: binding.buffer } : { texture: binding.texture })
  })) });
  const module = device.createShaderModule({ code: shader.code, label: name });
  return { layout, pipeline: device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [ layout ] }), compute: { module, entryPoint: shader.entryPoint } }) };
}

test("the shipped histogram kernels count every frame's bins as their DXBC does, through the general compute path", { skip }, async () =>
{
  const device = await getDevice();
  device.pushErrorScope("validation");
  const create = await kernel(device, "createhistograms");
  const merge = await kernel(device, "mergehistograms");

  for (const [ name, pixel ] of Object.entries(FRAMES))
  {
    const halves = new Uint16Array(WIDTH * HEIGHT * 4), stored = new Float32Array(WIDTH * HEIGHT * 4);
    for (let y = 0; y < HEIGHT; y++)
    {
      for (let x = 0; x < WIDTH; x++)
      {
        const rgb = pixel(x, y);
        for (let channel = 0; channel < 4; channel++)
        {
          const index = (y * WIDTH + x) * 4 + channel;
          halves[index] = toHalf(channel < 3 ? rgb[channel] : 1);
          stored[index] = fromHalf(halves[index]);
        }
      }
    }
    const expected = histograms(stored, WIDTH, HEIGHT, MIN_LOG, MAX_LOG);

    const texture = device.createTexture({ size: [ WIDTH, HEIGHT ], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture }, halves, { bytesPerRow: WIDTH * 8, rowsPerImage: HEIGHT }, [ WIDTH, HEIGHT ]);
    const buffer = (size, usage, data) =>
    {
      const created = device.createBuffer({ size, usage });
      if (data) device.queue.writeBuffer(created, 0, data);
      return created;
    };
    const local = buffer(expected.local.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST);
    const merged = buffer(65 * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST);
    // log MinLuminance and MaxLuminance, then ScreenTilesX, and for the merge ScreenTilesX and ScreenTilesY, as the
    // renderer sets them (Tr2PostProcessRenderer.cpp:1263-1264, :1249-1252).
    const createConstants = buffer(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, new Float32Array([ MIN_LOG, MAX_LOG, expected.tilesX, 0 ]));
    const mergeConstants = buffer(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, new Float32Array([ expected.tilesX, expected.tilesY, 0, 0 ]));
    const readback = buffer(expected.local.byteLength + 260, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);

    const encoder = device.createCommandEncoder();
    const dispatch = ({ layout, pipeline }, resources, groups) =>
    {
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, device.createBindGroup({ layout, entries: resources.map((resource, binding) => ({ binding, resource })) }));
      pass.dispatchWorkgroups(...groups);
      pass.end();
    };
    dispatch(create, [ { buffer: createConstants }, texture.createView(), { buffer: local } ], [ expected.tilesX, expected.tilesY, 1 ]);
    dispatch(merge, [ { buffer: mergeConstants }, { buffer: local }, { buffer: merged } ], [ Math.floor(expected.tilesX * expected.tilesY / 256) + 1, 1, 1 ]);
    encoder.copyBufferToBuffer(local, 0, readback, 0, expected.local.byteLength);
    encoder.copyBufferToBuffer(merged, 0, readback, expected.local.byteLength, 260);
    device.queue.submit([ encoder.finish() ]);
    await readback.mapAsync(GPUMapMode.READ);
    const bytes = readback.getMappedRange().slice(0);
    readback.unmap();

    assert.deepEqual(Array.from(new Uint32Array(bytes, 0, expected.local.length)), Array.from(expected.local), `${name}: tile bins`);
    assert.deepEqual(Array.from(new Uint32Array(bytes, expected.local.byteLength, 64)), Array.from(expected.merged.slice(0, 64)), `${name}: merged bins`);
    if (name === "stripes") assert.equal(expected.merged.slice(0, 64).filter((count) => count > 0).length, 64, "every bin filled");
    for (const created of [ texture, local, merged, createConstants, mergeConstants, readback ]) created.destroy();
  }
  assert.equal(await device.popErrorScope(), null);
});
