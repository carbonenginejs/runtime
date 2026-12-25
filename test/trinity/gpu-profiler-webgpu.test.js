// Tr2GpuProfiler on WebGPU (Tr2GpuProfiler.cpp:36-68). The device opens the captured frame's root zone before the
// scene (TriDevice.cpp:1169-1174), so the zone's first timestamp makes the command buffer the frame then records into
// (MetalWorkQueue.mm:847-850). The device is a fake that runs what is submitted: each timestamp write takes the next
// tick of a clock, and resolves and copies move the bytes.
import assert from "node:assert/strict";
import test from "node:test";

import { blue } from "../../npm/dist/blue/index.js";
import { trinity, Tr2GpuProfiler, Tr2RenderContext_GetMainThreadRenderContext, TriDevice } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { CjsWebgpuDevice } from "../../npm/dist/trinityal/webgpu/index.js";
import { CjsWebgpuRenderContextAL } from "../../npm/dist/trinityal/webgpu/internal.js";
import { g_currentFrameCounter, setCurrentFrameCounter } from "../../npm/dist/trinity/core/device/currentFrameCounter.js";

const SHADER_STAGE = Object.freeze({ VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
const BUFFER_USAGE = Object.freeze({ MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 });

// The browser's constants the GPU timer reads, which Node does not have.
globalThis.GPUBufferUsage ??= BUFFER_USAGE;
globalThis.GPUMapMode ??= { READ: 1 };

/** A GPUDevice with `timestamp-query` whose queue runs the submitted timestamp writes, resolves and copies. */
function fakeDevice()
{
  let clock = 0n;
  const encoders = [];
  const submits = [];
  const querySets = [];
  const run = {
    pass() {},
    timestamp({ querySet, beginningOfPassWriteIndex })
    {
      clock += 1000n;
      querySet.slots[beginningOfPassWriteIndex] = clock;
    },
    resolve({ querySet, first, count, destination, offset })
    {
      new BigUint64Array(destination.bytes.buffer, offset, count).set(querySet.slots.subarray(first, first + count));
    },
    copy({ source, sourceOffset, destination, destinationOffset, size })
    {
      destination.bytes.set(source.bytes.subarray(sourceOffset, sourceOffset + size), destinationOffset);
    }
  };
  const device = {
    features: new Set([ "timestamp-query" ]),
    limits: { maxBufferSize: 268435456 },
    lost: new Promise(() => {}),
    queue: {
      writeBuffer() {},
      writeTexture() {},
      submit(commandBuffers)
      {
        for (const commands of commandBuffers)
        {
          submits.push(commands);
          for (const command of commands) run[command.type](command);
        }
      },
      onSubmittedWorkDone: () => Promise.resolve()
    },
    pushErrorScope() {},
    popErrorScope: () => Promise.resolve(null),
    createShaderModule: descriptor => ({ descriptor }),
    createSampler: descriptor => ({ descriptor }),
    createBuffer: descriptor => ({
      descriptor,
      bytes: new Uint8Array(descriptor.size),
      mapAsync: () => Promise.resolve(),
      getMappedRange() { return this.bytes.buffer; },
      unmap() {},
      destroy() {}
    }),
    createQuerySet(descriptor)
    {
      const querySet = { descriptor, slots: new BigUint64Array(descriptor.count), destroy() {} };
      querySets.push(querySet);
      return querySet;
    },
    createCommandEncoder()
    {
      const commands = [];
      encoders.push(commands);
      return {
        beginRenderPass: () => { commands.push({ type: "pass" }); return { end() {} }; },
        beginComputePass: ({ timestampWrites }) => { commands.push({ type: "timestamp", ...timestampWrites }); return { end() {} }; },
        resolveQuerySet: (querySet, first, count, destination, offset) => commands.push({ type: "resolve", querySet, first, count, destination, offset }),
        copyBufferToBuffer: (source, sourceOffset, destination, destinationOffset, size) => commands.push({ type: "copy", source, sourceOffset, destination, destinationOffset, size }),
        finish: () => commands
      };
    },
    destroy() {}
  };
  return { device, encoders, submits, querySets };
}

test("a capture's root zone opens before the scene, in the frame's command buffer, and reports its GPU time", async () =>
{
  const fake = fakeDevice();
  const adapter = { requestDevice: async () => fake.device };
  const webgpu = new CjsWebgpuDevice({
    gpu: { requestAdapter: async () => adapter },
    adapter,
    device: fake.device,
    shaderStage: SHADER_STAGE,
    bufferUsage: BUFFER_USAGE
  });
  const al = new CjsWebgpuRenderContextAL({
    webgpu,
    renderTarget: { Configure() {}, GetWidth: () => 64, GetHeight: () => 64, GetFormat: () => "bgra8unorm", GetDepthFormat: () => null, GetSampleCount: () => 1 }
  });

  const previousDevice = trinity.device;
  const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
  renderContext.SetRenderContextAL(al);
  const device = new TriDevice();
  trinity.device = device;

  try
  {
    assert.equal(device.CreateSimpleDevice({ canvas: true }, 64, 64), true);
    // A host ticks the device before it renders; the tick starts the frame the capture is labelled with (TriDevice.cpp:805).
    setCurrentFrameCounter(g_currentFrameCounter + 1);
    const encoders = fake.encoders.length;
    const submits = fake.submits.length;
    const querySets = fake.querySets.length;
    const profiler = Tr2GpuProfiler.GetProfiler();

    profiler.Capture();
    assert.equal(device.Render(), true);

    assert.equal(fake.encoders.length - encoders, 1, "one command encoder for the frame");
    assert.equal(fake.submits.length - submits, 1, "submitted once");
    assert.equal(fake.querySets.length - querySets, 1, "the root zone's timer");
    const root = fake.querySets.at(-1);
    const writes = fake.submits.at(-1)
      .filter(command => command.type === "timestamp")
      .map(command => [ command.querySet === root ? "root" : "frame", command.beginningOfPassWriteIndex ]);
    assert.deepEqual(writes, [ [ "root", 0 ], [ "frame", 0 ], [ "root", 1 ], [ "frame", 1 ] ],
      "the root zone's first timestamp leads the frame's command buffer, ahead of the frame timer's");

    // The timestamps are mapped after the submit; the fence counts submitted frames.
    await new Promise(resolve => setImmediate(resolve));
    const [ owner, label, stats, children ] = profiler.GetFrameReport();
    assert.equal(owner, null);
    assert.match(label, /^Frame \d+$/);
    assert.ok(root.slots[1] > root.slots[0]);
    assert.equal(stats["GPU Time"], Math.fround(Number(root.slots[1] - root.slots[0]) / 1e9));
    assert.deepEqual(children, []);
  }
  finally
  {
    blue.os.UnregisterForTicks(device, TriDevice.TICK_COOKIE);
    trinity.device = previousDevice;
    renderContext.SetRenderContextAL(new Tr2RenderContextALStub());
  }
});
