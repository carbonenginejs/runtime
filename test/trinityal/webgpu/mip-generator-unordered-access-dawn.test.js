// DX12's unordered-access mip path (Tr2TextureALDx12.cpp:231-450), which the WebGPU AL takes for a shader-resource
// texture with an unordered-access view (Carbon known defect CE-487), on a real device (Dawn, the `webgpu` package).
// DX12 samples the mip above at each texel's centre with a linear, clamped sampler (dx12/Utilities.cpp:1672-1686);
// r32float is not filterable in WebGPU, so the AL takes that sample by hand, and these pin its result.

import assert from "node:assert/strict";
import test from "node:test";

import { getDevice, releaseDevice } from "../../shadercompiler/support/dawn.js";
import { CjsWebgpuMipGenerator } from "../../../npm/dist/trinityal/webgpu/core/CjsWebgpuMipGenerator.js";

test.after(releaseDevice);

/** Mip 0's texels: non-linear in x, so a weighted sample and a plain average differ; each layer distinct. */
const values = (layer, x, y) => layer * 1000 + y * 16 + x * x;

/**
 * Generates mip 1 of a width x height r32float array texture whose mip 0 holds `values`, and reads it back.
 *
 * @param {GPUDevice} device The device.
 * @param {number} width Mip 0's width.
 * @param {number} height Mip 0's height.
 * @param {number} layers Array layers.
 * @returns {Promise<{mipWidth: number, mipHeight: number, read: Function}>} Mip 1's size and a texel reader.
 */
async function GenerateMip1(device, width, height, layers)
{
  const texture = device.createTexture({
    size: [ width, height, layers ],
    format: "r32float",
    mipLevelCount: 2,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC
  });

  for (let layer = 0; layer < layers; layer++)
  {
    const data = new Float32Array(width * height);
    for (let y = 0; y < height; y++)
    {
      for (let x = 0; x < width; x++) data[y * width + x] = values(layer, x, y);
    }
    device.queue.writeTexture({ texture, origin: [ 0, 0, layer ] }, data, { bytesPerRow: width * 4, rowsPerImage: height }, [ width, height, 1 ]);
  }

  const mipWidth = Math.max(1, width >> 1);
  const mipHeight = Math.max(1, height >> 1);
  const bytesPerRow = Math.ceil((mipWidth * 4) / 256) * 256;
  const buffer = device.createBuffer({ size: bytesPerRow * mipHeight * layers, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const encoder = device.createCommandEncoder();

  new CjsWebgpuMipGenerator(device).EncodeUnorderedAccessPath(encoder, texture);
  encoder.copyTextureToBuffer({ texture, mipLevel: 1 }, { buffer, bytesPerRow, rowsPerImage: mipHeight }, [ mipWidth, mipHeight, layers ]);
  device.queue.submit([ encoder.finish() ]);

  await buffer.mapAsync(GPUMapMode.READ);
  const texels = new Float32Array(buffer.getMappedRange().slice(0));
  buffer.unmap();
  buffer.destroy();
  texture.destroy();

  const read = (layer, x, y) => texels[((layer * mipHeight + y) * bytesPerRow) / 4 + x];
  return { mipWidth, mipHeight, read };
}

/** DX12's sample in doubles: mip 0 read linearly, clamped to the edge, at mip 1's texel centre. */
function Bilinear(width, height, layer, x, y, mipWidth, mipHeight)
{
  const px = ((x + 0.5) / mipWidth) * width - 0.5;
  const py = ((y + 0.5) / mipHeight) * height - 0.5;
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const wx = px - x0;
  const wy = py - y0;
  const at = (sx, sy) => values(layer, Math.min(Math.max(sx, 0), width - 1), Math.min(Math.max(sy, 0), height - 1));
  return (at(x0, y0) * (1 - wx) + at(x0 + 1, y0) * wx) * (1 - wy) + (at(x0, y0 + 1) * (1 - wx) + at(x0 + 1, y0 + 1) * wx) * wy;
}

test("on even sizes each mip-1 texel of an r32float array texture is the average of its 2x2 block, on every layer", async () =>
{
  const device = await getDevice();
  const { mipWidth, mipHeight, read } = await GenerateMip1(device, 8, 6, 4);

  for (let layer = 0; layer < 4; layer++)
  {
    for (let y = 0; y < mipHeight; y++)
    {
      for (let x = 0; x < mipWidth; x++)
      {
        const average = (values(layer, 2 * x, 2 * y) + values(layer, 2 * x + 1, 2 * y)
          + values(layer, 2 * x, 2 * y + 1) + values(layer, 2 * x + 1, 2 * y + 1)) / 4;
        assert.ok(Math.abs(read(layer, x, y) - average) < 1e-3, `layer ${layer} (${x}, ${y}): ${read(layer, x, y)} against ${average}`);
      }
    }
  }
});

test("a texture's mip records are made once and regenerate from its current contents", async () =>
{
  const device = await getDevice();
  const generator = new CjsWebgpuMipGenerator(device);
  const texture = device.createTexture({
    size: [ 4, 4, 1 ],
    format: "r32float",
    mipLevelCount: 2,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC
  });
  const buffer = device.createBuffer({ size: 256 * 2, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const generate = async (value) =>
  {
    device.queue.writeTexture({ texture }, new Float32Array(16).fill(value), { bytesPerRow: 16, rowsPerImage: 4 }, [ 4, 4, 1 ]);
    const encoder = device.createCommandEncoder();
    generator.EncodeUnorderedAccessPath(encoder, texture);
    encoder.copyTextureToBuffer({ texture, mipLevel: 1 }, { buffer, bytesPerRow: 256, rowsPerImage: 2 }, [ 2, 2, 1 ]);
    device.queue.submit([ encoder.finish() ]);
    await buffer.mapAsync(GPUMapMode.READ);
    const first = new Float32Array(buffer.getMappedRange(0, 4).slice(0))[0];
    buffer.unmap();
    return first;
  };

  assert.equal(await generate(3), 3);
  const records = generator._unorderedAccessMips.get(texture);
  assert.equal(await generate(7), 7);
  assert.equal(generator._unorderedAccessMips.get(texture), records);
  buffer.destroy();
  texture.destroy();
});

test("on odd sizes each mip-1 texel is the clamped bilinear sample at its centre, not a plain 2x2 average", async () =>
{
  const device = await getDevice();
  const { mipWidth, mipHeight, read } = await GenerateMip1(device, 7, 5, 2);
  let differsFromAverage = false;

  for (let layer = 0; layer < 2; layer++)
  {
    for (let y = 0; y < mipHeight; y++)
    {
      for (let x = 0; x < mipWidth; x++)
      {
        const expected = Bilinear(7, 5, layer, x, y, mipWidth, mipHeight);
        const average = (values(layer, 2 * x, 2 * y) + values(layer, 2 * x + 1, 2 * y)
          + values(layer, 2 * x, 2 * y + 1) + values(layer, 2 * x + 1, 2 * y + 1)) / 4;
        assert.ok(Math.abs(read(layer, x, y) - expected) < 1e-2, `layer ${layer} (${x}, ${y}): ${read(layer, x, y)} against ${expected}`);
        if (Math.abs(expected - average) > 0.1) differsFromAverage = true;
      }
    }
  }

  assert.equal(differsFromAverage, true);
});
