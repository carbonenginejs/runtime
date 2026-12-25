import assert from "node:assert/strict";
import test from "node:test";

import { blue } from "../../npm/dist/blue/index.js";
import { CcpStatistics } from "../../npm/dist/global/statistics/CcpStatistics.js";
import { trinity, Tr2RenderContext_GetMainThreadRenderContext, TriDevice } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { CjsWebgpuDevice } from "../../npm/dist/trinityal/webgpu/index.js";
import { CjsWebgpuRenderContextAL } from "../../npm/dist/trinityal/webgpu/internal.js";

// Carbon's Metal context starts m_frameSemaphore at 2 (MetalWorkQueue.mm:97), waits on it for every frame (:557) and
// signals it when the GPU finishes one (:654-667). Ours skips the tick instead of waiting.

const flush = () => new Promise(resolve => setImmediate(resolve));

/** A main context on WebGPU whose queue finishes a frame only when `finish` says so, and a device drawing one job. */
async function withSlowGpu(body)
{
  const waiting = [];
  let lose;
  const gpuDevice = {
    features: new Set(),
    limits: { maxBufferSize: 268435456 },
    lost: new Promise(resolve => { lose = () => resolve({ reason: "unknown", message: "lost" }); }),
    queue: { writeBuffer() {}, writeTexture() {}, submit() {}, onSubmittedWorkDone: () => new Promise(resolve => waiting.push(resolve)) },
    pushErrorScope() {},
    popErrorScope: () => Promise.resolve(null),
    createShaderModule: () => ({}),
    createSampler: () => ({}),
    createBuffer: () => ({ destroy() {} }),
    createCommandEncoder: () => ({ beginRenderPass: () => ({ end() {}, setViewport() {}, setScissorRect() {} }), finish: () => "commands" }),
    destroy() {}
  };
  const webgpu = new CjsWebgpuDevice({
    device: gpuDevice,
    shaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
    bufferUsage: { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256 }
  });
  const al = new CjsWebgpuRenderContextAL({
    webgpu,
    dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
    renderTarget: {
      Configure() {},
      AcquireFrame: () => ({}),
      CreateRenderPassDescriptor: () => ({}),
      GetWidth: () => 64,
      GetHeight: () => 64,
      GetFormat: () => "bgra8unorm",
      GetDepthFormat: () => null,
      GetSampleCount: () => 1
    }
  });
  const previousDevice = trinity.device;
  const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
  renderContext.SetRenderContextAL(al);
  const device = new TriDevice();
  trinity.device = device;
  const frames = { updated: 0, drawn: 0 };
  const finish = async () => { waiting.shift()(); await flush(); };

  try
  {
    assert.equal(device.CreateSimpleDevice({ canvas: true }, 64, 64), true);
    // A frame draws into the canvas, which is what makes it one; a pick or a capture only ends a scene of its own.
    device.SetRenderJobs({
      RunUpdate() { frames.updated += 1; },
      Run()
      {
        frames.drawn += 1;
        al.SetRenderTarget(0, al.GetDefaultBackBuffer());
        al.Clear({ clearColor: true });
      }
    });
    await body({ device, al, frames, finish, waiting, lose });
  }
  finally
  {
    blue.os.UnregisterForTicks(device, TriDevice.TICK_COOKIE);
    trinity.device = previousDevice;
    renderContext.SetRenderContextAL(new Tr2RenderContextALStub());
  }
}

test("a frame is not started while the GPU has two unfinished, and is once it finishes one", async () =>
{
  await withSlowGpu(async ({ device, al, frames, finish, waiting }) =>
  {
    device.HandleRenderTick(0, 0);
    device.HandleRenderTick(0, 0);
    assert.deepEqual(frames, { updated: 2, drawn: 2 });
    assert.equal(waiting.length, 2, "both are with the GPU");

    device.HandleRenderTick(0, 0);
    device.HandleRenderTick(0, 0);
    assert.deepEqual(frames, { updated: 2, drawn: 2 }, "neither updated nor drawn");

    let settled = false;
    const wait = al.WaitForFrame().then(() => { settled = true; });
    await flush();
    assert.equal(settled, false, "WaitForFrame holds while the oldest frame is unfinished");
    await finish();
    await wait;

    device.HandleRenderTick(0, 0);
    device.HandleRenderTick(0, 0);
    assert.deepEqual(frames, { updated: 3, drawn: 3 }, "one finished, so one starts");
  });
});

test("a pick between frames is no frame: it neither ages the frame number nor uses up the limit", async () =>
{
  const entry = blue.statistics.Find("Trinity/AL/FramesInFlight");

  await withSlowGpu(async ({ device, al, frames, finish }) =>
  {
    blue.settings.SetValue("webgpuMaxFramesInFlight", 1);
    try
    {
      device.HandleRenderTick(0, 0);
      const recording = al.GetRecordingFrameNumber();
      await finish();

      for (let i = 0; i < 5; i++) { al.BeginScene(); al.EndScene(); }
      CcpStatistics.Update();
      assert.equal(al.GetRecordingFrameNumber(), recording, "the pool ages by this number");
      assert.equal(al.IsFrameLimitReached(), false);
      assert.equal(entry.GetValue(), 0);

      device.HandleRenderTick(0, 0);
      assert.equal(frames.drawn, 2);
      assert.equal(al.GetRecordingFrameNumber(), recording + 1);
    }
    finally
    {
      blue.settings.SetValue("webgpuMaxFramesInFlight", 2);
    }
  });
});

test("at a limit of 1 a skipped tick presents nothing, and the next one starts once the frame is finished", async () =>
{
  await withSlowGpu(async ({ device, al, frames, finish }) =>
  {
    blue.settings.SetValue("webgpuMaxFramesInFlight", 1);
    try
    {
      for (let frame = 1; frame <= 5; frame++)
      {
        device.HandleRenderTick(0, 0);
        assert.equal(frames.drawn, frame);

        for (let i = 0; i < 3; i++) device.HandleRenderTick(0, 0);
        assert.equal(frames.drawn, frame, "skipped");
        assert.equal(al.GetRenderedFrameNumber(), frame, "a skipped tick does not present");

        const wait = al.WaitForFrame();
        await finish();
        await wait;
        assert.equal(al.IsFrameLimitReached(), false);
      }
    }
    finally
    {
      blue.settings.SetValue("webgpuMaxFramesInFlight", 2);
    }
  });
});

test("a device lost with a frame in flight is found once the browser settles that frame", async () =>
{
  await withSlowGpu(async ({ device, al, frames, finish, lose }) =>
  {
    blue.settings.SetValue("webgpuMaxFramesInFlight", 1);
    try
    {
      device.HandleRenderTick(0, 0);
      lose();
      await flush();
      device.HandleRenderTick(0, 0);
      assert.equal(frames.drawn, 1, "the limit still holds the tick");

      // A lost device settles its queue's promises, as a finished frame does.
      await finish();
      assert.equal(al.IsFrameLimitReached(), false);
      device.HandleRenderTick(0, 0);
      assert.equal(device._deviceLost, true, "the tick reaches the loss");
      assert.equal(frames.drawn, 1);
    }
    finally
    {
      blue.settings.SetValue("webgpuMaxFramesInFlight", 2);
    }
  });
});

test("Trinity/AL/FramesInFlight counts the presented frames the GPU has not finished", async () =>
{
  const entry = blue.statistics.Find("Trinity/AL/FramesInFlight");
  const read = () => { CcpStatistics.Update(); return entry.GetValue(); };

  await withSlowGpu(async ({ device, finish }) =>
  {
    device.HandleRenderTick(0, 0);
    assert.equal(read(), 1);
    device.HandleRenderTick(0, 0);
    assert.equal(read(), 2);

    await finish();
    assert.equal(read(), 1);
    await finish();
    assert.equal(read(), 0);
  });
});

test("webgpuMaxFramesInFlight is 2 and takes effect on the next frame", async () =>
{
  assert.equal(blue.settings.GetDefault("webgpuMaxFramesInFlight"), 2);

  await withSlowGpu(async ({ device, frames }) =>
  {
    try
    {
      blue.settings.SetValue("webgpuMaxFramesInFlight", 1);
      for (let i = 0; i < 4; i++) device.HandleRenderTick(0, 0);
      assert.equal(frames.drawn, 1);

      blue.settings.SetValue("webgpuMaxFramesInFlight", 3);
      for (let i = 0; i < 4; i++) device.HandleRenderTick(0, 0);
      assert.equal(frames.drawn, 3);
    }
    finally
    {
      blue.settings.SetValue("webgpuMaxFramesInFlight", 2);
    }
  });
});

test("a hidden window draws one tick in 50 (TriDevice.cpp:1262-1276)", () =>
{
  const device = new TriDevice();
  const { WINDOW_HIDDEN, WINDOW_OUT_OF_FOCUS } = TriDevice.ThrottlingReason;
  const drawnIn = ticks => { let drawn = 0; for (let i = 0; i < ticks; i++) if (!device.ShouldSkipFrame()) drawn += 1; return drawn; };

  assert.equal(drawnIn(100), 100);

  device.SetThrottling(WINDOW_HIDDEN, true);
  device.SetThrottling(WINDOW_OUT_OF_FOCUS, true);
  assert.equal(device.GetThrottling(WINDOW_HIDDEN), true);
  assert.equal(drawnIn(100), 2);

  device.allowThrottling = false;
  assert.equal(drawnIn(100), 100);
  device.allowThrottling = true;

  device.SetThrottling(WINDOW_HIDDEN, false);
  assert.equal(device.GetThrottling(WINDOW_HIDDEN), false);
  assert.equal(device.GetThrottling(WINDOW_OUT_OF_FOCUS), true, "the other reason stays");
  assert.equal(drawnIn(100), 100);
});
