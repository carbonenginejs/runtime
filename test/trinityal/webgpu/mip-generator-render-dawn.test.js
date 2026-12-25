// The WebGPU AL's render-path mip generation, which Metal's GenerateMipMaps stands for (Tr2TextureALMetal.mm:918-927),
// on a real device (Dawn, the `webgpu` package). Each mip is drawn from the one above with a linear sampler, and the
// views and bind groups a texture needs are made once and kept, so a second generation must read the new contents.

import assert from "node:assert/strict";
import test from "node:test";

import { getDevice, releaseDevice } from "../../shadercompiler/support/dawn.js";
import { CjsWebgpuMipGenerator } from "../../../npm/dist/trinityal/webgpu/core/CjsWebgpuMipGenerator.js";

test.after(releaseDevice);

/** Mip 0's red channel at a texel, offset so a second fill differs everywhere; other channels are 0, alpha 255. */
const red = (offset, x, y) => (offset + x * 32 + y * 16) % 256;

/**
 * Fills mip 0 of a width x height rgba8unorm texture, generates its mips and reads mip 1's red channel back.
 *
 * @param {GPUDevice} device The device.
 * @param {CjsWebgpuMipGenerator} generator The generator, kept across calls.
 * @param {GPUTexture} texture The texture, with two mips.
 * @param {number} offset The fill's offset.
 * @returns {Promise<Function>} A reader of mip 1's red channel.
 */
async function Generate(device, generator, texture, offset)
{
  const { width, height } = texture;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
  {
    for (let x = 0; x < width; x++)
    {
      data[(y * width + x) * 4] = red(offset, x, y);
      data[(y * width + x) * 4 + 3] = 255;
    }
  }
  device.queue.writeTexture({ texture }, data, { bytesPerRow: width * 4, rowsPerImage: height }, [ width, height, 1 ]);

  const mipWidth = width >> 1, mipHeight = height >> 1;
  const bytesPerRow = 256;
  const buffer = device.createBuffer({ size: bytesPerRow * mipHeight, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const encoder = device.createCommandEncoder();
  generator.Encode(encoder, texture);
  encoder.copyTextureToBuffer({ texture, mipLevel: 1 }, { buffer, bytesPerRow, rowsPerImage: mipHeight }, [ mipWidth, mipHeight, 1 ]);
  device.queue.submit([ encoder.finish() ]);

  await buffer.mapAsync(GPUMapMode.READ);
  const texels = new Uint8Array(buffer.getMappedRange().slice(0));
  buffer.unmap();
  buffer.destroy();
  return (x, y) => texels[y * bytesPerRow + x * 4];
}

test("each mip-1 texel is its 2x2 block's average, and a second generation reads the new contents", async () =>
{
  const device = await getDevice();
  const generator = new CjsWebgpuMipGenerator(device);
  const texture = device.createTexture({
    size: [ 8, 4, 1 ],
    format: "rgba8unorm",
    mipLevelCount: 2,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC
  });

  for (const offset of [ 0, 100 ])
  {
    const read = await Generate(device, generator, texture, offset);
    for (let y = 0; y < 2; y++)
    {
      for (let x = 0; x < 4; x++)
      {
        const average = (red(offset, 2 * x, 2 * y) + red(offset, 2 * x + 1, 2 * y) + red(offset, 2 * x, 2 * y + 1) + red(offset, 2 * x + 1, 2 * y + 1)) / 4;
        assert.ok(Math.abs(read(x, y) - average) <= 1, `offset ${offset} (${x}, ${y}): ${read(x, y)} against ${average}`);
      }
    }
  }
  texture.destroy();
});
