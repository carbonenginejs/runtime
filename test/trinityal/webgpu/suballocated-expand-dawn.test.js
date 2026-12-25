// The shared geometry buffer's Expand on a real WebGPU device (Dawn, the
// `webgpu` package). Expand copies the old buffer into a larger one
// (Tr2SuballocatedBuffer.cpp:123-160). WebGPU validates the copy: the source
// must have been created with COPY_SRC, which the backend gives a buffer with
// CPU read, as Carbon creates the pool's (cpp:114, :137). The stub refuses the
// copy outright, so only a real device shows whether the old contents survive.

import assert from "node:assert/strict";
import test from "node:test";

import { getDevice, releaseDevice } from "../../shadercompiler/support/dawn.js";
import { CjsWebgpuDevice } from "../../../npm/dist/trinityal/webgpu/index.js";
import { CjsWebgpuRenderContextAL } from "../../../npm/dist/trinityal/webgpu/internal.js";
import { Tr2RenderContext } from "../../../npm/dist/trinity/core/index.js";
import { Tr2SuballocatedBuffer } from "../../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBuffer.js";
import { Tr2GpuUsage } from "../../../npm/dist/trinityal/consts/index.js";

test.after(releaseDevice);

/**
 * Reads a GPU buffer's first bytes back through a staging copy.
 *
 * @param {GPUDevice} device The device.
 * @param {GPUBuffer} buffer The buffer to read.
 * @param {number} size Bytes.
 * @returns {Promise<Uint8Array>} The bytes.
 */
async function ReadBack(device, buffer, size)
{
  const staging = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const encoder = device.createCommandEncoder();
  encoder.copyBufferToBuffer(buffer, 0, staging, 0, size);
  device.queue.submit([ encoder.finish() ]);
  await staging.mapAsync(GPUMapMode.READ);
  const bytes = new Uint8Array(staging.getMappedRange()).slice();
  staging.unmap();
  staging.destroy();
  return bytes;
}

test("Expand keeps the old contents on a real WebGPU device", async () =>
{
  const device = await getDevice();
  const webgpu = new CjsWebgpuDevice({ device });
  const al = new CjsWebgpuRenderContextAL({ webgpu,
    dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
    renderTarget: { GetWidth: () => 1, GetHeight: () => 1, GetFormat: () => "bgra8unorm", GetDepthFormat: () => null, GetSampleCount: () => 1 }
  });
  al.CreateDevice();
  const context = new Tr2RenderContext();
  context.SetRenderContextAL(al);

  const pool = new Tr2SuballocatedBuffer("dawn expand", Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER | Tr2GpuUsage.SHADER_RESOURCE, 256, 1024);
  try
  {
    const first = new Uint8Array(128);
    for (let i = 0; i < first.length; i++) first[i] = i + 1;
    const kept = pool.Allocate(4, 32, first, context);
    assert.equal(kept.GetBuffer().GetSize(), 256);

    // 256 bytes more do not fit: Expand makes the buffer 512 bytes and copies the first 256 in.
    device.pushErrorScope("validation");
    const grown = pool.Allocate(4, 64, new Uint8Array(256).fill(0xee), context);
    const error = await device.popErrorScope();
    assert.equal(error, null, error ? error.message : "");
    assert.equal(grown.GetBuffer(), kept.GetBuffer(), "one handle, grown");
    assert.equal(kept.GetBuffer().GetSize(), 512);

    const bytes = await ReadBack(device, kept.GetBuffer().TrinityALImpl_GetObject().GetDeviceBuffer(), 512);
    assert.deepEqual(Array.from(bytes.subarray(kept.GetOffset(), kept.GetOffset() + 128)), Array.from(first), "the first allocation survived the copy");
    assert.ok(bytes.subarray(grown.GetOffset(), grown.GetOffset() + 256).every(value => value === 0xee), "the second allocation is in the grown buffer");
  }
  finally
  {
    pool.ReleaseResources();
  }
});

test("after Expand the copied range's CPU shadow holds the device's bytes, so an unaligned write keeps its neighbours", async () =>
{
  const device = await getDevice();
  const webgpu = new CjsWebgpuDevice({ device });
  const al = new CjsWebgpuRenderContextAL({ webgpu,
    dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
    renderTarget: { GetWidth: () => 1, GetHeight: () => 1, GetFormat: () => "bgra8unorm", GetDepthFormat: () => null, GetSampleCount: () => 1 }
  });
  al.CreateDevice();
  const context = new Tr2RenderContext();
  context.SetRenderContextAL(al);

  const pool = new Tr2SuballocatedBuffer("dawn expand shadow", Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER | Tr2GpuUsage.SHADER_RESOURCE, 256, 1024);
  try
  {
    const first = new Uint8Array(128);
    for (let i = 0; i < first.length; i++) first[i] = i + 1;
    const kept = pool.Allocate(4, 32, first, context);
    pool.Allocate(4, 64, new Uint8Array(256).fill(0xee), context);
    assert.equal(kept.GetBuffer().GetSize(), 512, "expanded");

    // Bytes 5-7 of the first allocation: UpdateBuffer widens the upload to bytes 4-7 from the shadow.
    assert.equal(kept.Update(new Uint8Array([ 0xa1, 0xa2, 0xa3 ]), context, 5, 3), 0);

    const buffer = kept.GetBuffer().TrinityALImpl_GetObject();
    const bytes = await ReadBack(device, buffer.GetDeviceBuffer(), 512);
    const start = kept.GetOffset();
    assert.deepEqual(Array.from(bytes.subarray(start + 3, start + 10)), [ 4, 5, 0xa1, 0xa2, 0xa3, 9, 10 ], "the widened write kept bytes 4 and 8");
    assert.deepEqual(Array.from(buffer._shadow), Array.from(bytes), "shadow and device agree byte for byte");
  }
  finally
  {
    pool.ReleaseResources();
  }
});
