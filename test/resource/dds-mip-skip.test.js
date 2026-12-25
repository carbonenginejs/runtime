import assert from "node:assert/strict";
import test from "node:test";
import { CjsImageFormat } from "../../npm/dist/resource/format/index.js";
import { BitmapDimensions, LoadParameters } from "../../npm/dist/resource/imageio/index.js";
import { PixelFormat } from "../../npm/dist/resource/consts/pixelFormat.js";
import { TextureType } from "../../npm/dist/resource/consts/textureType.js";

/**
 * A decoded packet whose every mip of every element is filled with its own byte, element * 16 + mip, so a kept range
 * shows which mips it holds.
 */
function packet(type, width, height, mipCount, arraySize, depth = 1)
{
  const description = { type, format: PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, width, height, depth, mipCount, arraySize };
  const dimensions = BitmapDimensions.create__AllFields(type, description.format, width, height, depth, mipCount, arraySize);
  const sizes = Array.from({ length: mipCount }, (_, level) => dimensions.GetMipSize(level));
  const element = sizes.reduce((sum, size) => sum + size, 0);
  const data = new Uint8Array(element * arraySize);
  for (let index = 0; index < arraySize; index++)
  {
    let offset = index * element;
    for (let level = 0; level < mipCount; level++)
    {
      data.fill(index * 16 + level, offset, offset + sizes[level]);
      offset += sizes[level];
    }
  }
  return { description, data };
}

test("a skip of 0 keeps the packet's own array and description (byte-identical to no parameters)", () =>
{
  for (const source of [ packet(TextureType.TEX_TYPE_2D, 64, 64, 7, 1), packet(TextureType.TEX_TYPE_2D, 64, 64, 7, 3), packet(TextureType.TEX_TYPE_CUBE, 32, 32, 6, 6) ])
  {
    const plain = CjsImageFormat.createBitmap(source);
    const skipped = CjsImageFormat.createBitmap(source, new LoadParameters("a.dds", 0, 255));
    assert.equal(skipped.GetRawData(), source.data);
    assert.equal(plain.GetRawData(), source.data);
    assert.deepEqual([ skipped.GetWidth(), skipped.GetHeight(), skipped.GetTrueMipCount(), skipped.GetArraySize() ],
      [ plain.GetWidth(), plain.GetHeight(), plain.GetTrueMipCount(), plain.GetArraySize() ]);
  }
});

test("a 2D texture drops its first mips as Carbon's DDS reader does, viewing the packet without changing it (Tr2DdsHandler.cpp:484-516)", () =>
{
  const source = packet(TextureType.TEX_TYPE_2D, 64, 64, 7, 1), before = source.data.slice();
  const bitmap = CjsImageFormat.createBitmap(source, new LoadParameters("a.dds", 2, 255));
  assert.deepEqual([ bitmap.GetWidth(), bitmap.GetHeight(), bitmap.GetTrueMipCount() ], [ 16, 16, 5 ]);
  assert.equal(bitmap.GetRawData()[0], 2, "mip 2 is the first kept");
  assert.equal(bitmap.GetRawData().buffer, source.data.buffer, "one element is a view of the packet's data");
  assert.deepEqual(source.data, before, "the packet is left as it is");
});

test("each array element keeps its own chain from the first kept mip (ReadImagePixels, Tr2DdsHandler.cpp:844-854)", () =>
{
  const source = packet(TextureType.TEX_TYPE_2D, 32, 32, 6, 3), before = source.data.slice();
  const bitmap = CjsImageFormat.createBitmap(source, new LoadParameters("a.dds", 1, 255));
  assert.deepEqual([ bitmap.GetWidth(), bitmap.GetTrueMipCount(), bitmap.GetArraySize() ], [ 16, 5, 3 ]);
  const element = bitmap.GetArrayElementSize();
  for (let index = 0; index < 3; index++) assert.equal(bitmap.GetRawData()[index * element], index * 16 + 1);
  assert.deepEqual(source.data, before);
});

test("a cube keeps every mip, and so does a texture of 8 pixels or less (Tr2DdsHandler.cpp:484-485; Tr2ImageHandler.cpp:165-191)", () =>
{
  const cube = packet(TextureType.TEX_TYPE_CUBE, 32, 32, 6, 6);
  assert.equal(CjsImageFormat.createBitmap(cube, new LoadParameters("a_cube.dds", 2, 255)).GetRawData(), cube.data);
  const small = packet(TextureType.TEX_TYPE_2D, 8, 8, 4, 1);
  assert.equal(CjsImageFormat.createBitmap(small, new LoadParameters("a.dds", 2, 255)).GetTrueMipCount(), 4);
});
