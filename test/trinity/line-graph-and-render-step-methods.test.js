import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2LineGraph, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext, TriRenderStep } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";

test("Tr2LineGraph name and colour accessors", () =>
{
  const graph = new Tr2LineGraph();
  graph.name = "fps";
  assert.equal(graph.GetName(), "fps");

  graph.SetColor([ 0.25, 0.5, 0.75, 1 ]);
  const out = new Float32Array(4);
  assert.equal(graph.GetColor(out), out);
  assert.deepEqual(Array.from(out), [ 0.25, 0.5, 0.75, 1 ]);
  out[0] = 9;
  assert.equal(graph.color[0], 0.25);
});

test("Tr2LineGraph prepares its line list and releases it (Tr2LineGraph.cpp:41-114, :175-192)", t =>
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  context.SetRenderContextAL(al);
  const previousManager = blue.resMan;
  blue.resMan = new BlueResMan();
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  try
  {
    const graph = new Tr2LineGraph();
    assert.equal(graph.PrepareResources(), true);
    assert.equal(graph._vertexBuffer.IsValid(), true, "the line list for 200 samples");
    assert.equal(graph._primitiveCount, 199);

    // The line-graph effect has not loaded, so the graph is not prepared and Render returns before it draws.
    graph.Add(3);
    graph.Render(1, context);
    assert.equal(graph.GetMaxValue(), 0, "m_maxValue is the last drawn maximum");

    graph.ReleaseResources(0);
    assert.equal(graph._vertexBuffer.IsValid(), false);
  }
  finally
  {
    blue.resMan = previousManager;
    context.SetRenderContextAL(previousAL);
  }
});

test("Tr2Renderer.printfImmediate__XY draws in a 1024 by 512 rect at x, y inside the viewport (Tr2Renderer.cpp:640-669)", () =>
{
  const calls = [];
  const previous = Tr2Renderer._debugTextRenderer;
  Tr2Renderer._debugTextRenderer = { VprintfImmediate: (renderContext, font, rect, format, color, msg, args) => calls.push({ rect: { ...rect }, msg, args }) };
  try
  {
    const context = { GetViewport: () => ({ x: 10, y: 20, width: 640, height: 480 }) };
    Tr2Renderer.printfImmediate__XY(context, 5, 7, 0xffffffff, 0, "left %d", 1);
    Tr2Renderer.printfImmediate__XY(context, 5, 7, 0xffffffff, 2, "right");
    assert.deepEqual(calls[0], { rect: { left: 15, top: 27, right: 1039, bottom: 539 }, msg: "left %d", args: [ 1 ] });
    assert.deepEqual(calls[1].rect, { left: -1009, top: 27, right: 15, bottom: 539 }, "TRI_DFS_RIGHT ends the rect at x");
  }
  finally
  {
    Tr2Renderer._debugTextRenderer = previous;
  }
});

test("TriRenderStep's timer accessors forward to its embedded Tr2ProfileTimer (TriRenderStep.cpp:60-98)", () =>
{
  const calls = [];
  const timer = {};
  for (const name of [ "GetCaptureGpuTime", "SetCaptureGpuTime", "GetCaptureCpuTime", "SetCaptureCpuTime", "GpuTime", "CpuTime", "GetStatName", "SetStatName" ])
  {
    timer[name] = (...args) => { calls.push([ name, ...args ]); return name; };
  }
  const step = { _timer: timer };
  for (const name of [ "GetCaptureGpuTime", "GetCaptureCpuTime", "GpuTime", "CpuTime", "GetStatName" ])
  {
    assert.equal(TriRenderStep.prototype[`_${name}`].call(step), name, name + " answers the timer's");
  }
  for (const name of [ "SetCaptureGpuTime", "SetCaptureCpuTime", "SetStatName" ]) TriRenderStep.prototype[`_${name}`].call(step, name === "SetStatName" ? "step" : true);
  assert.deepEqual(calls.slice(-3), [ [ "SetCaptureGpuTime", true ], [ "SetCaptureCpuTime", true ], [ "SetStatName", "step" ] ]);
});
