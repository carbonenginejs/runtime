// TriStepRenderFps.Execute (TriStepRenderFps.cpp:83-288): the quarter-second frame-rate average, its colour, and the
// statistics text drawn through Tr2Renderer's debug text, with BeOS, the statistics and the renderer mocked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { g_ccpStatistics_vertexCount } from "../../npm/dist/trinityal/index.js";
import {
  EveSpaceSceneRenderDriver,
  GetEffectPathDefaults,
  Tr2Renderer,
  Tr2RenderContext_GetMainThreadRenderContext,
  TriRenderStep,
  TriStepRenderFps
} from "../../npm/dist/trinity/index.js";
import { TriDebugFont, TriDebugFontStyle } from "../../npm/dist/trinity/core/index.js";

const TICKS_PER_SECOND = 10000000;

/** Runs the step with mocked BeOS, statistics and renderer; returns the prints and a frame function. */
function harness(t, step)
{
  const prints = [];
  const frame = { realTime: 0, fps: 0 };
  t.mock.method(blue.os, "GetInfo", () => ({ realTime: frame.realTime, fps: frame.fps }));
  t.mock.method(Tr2Renderer, "printfImmediate__Rect", (...args) => prints.push(args));
  t.mock.method(Tr2Renderer, "GetCurrentFrameCounter", () => 1234);
  t.mock.method(g_ccpStatistics_vertexCount, "GetValue", () => 9000);
  t.mock.method(Tr2RenderContext_GetMainThreadRenderContext(), "GetRenderTargetSize", () => ({ result: 0, width: 1280, height: 720 }));
  const context = { GetEffectStateManager: () => ({ GetViewport: () => ({ x: 100, y: 200, width: 800, height: 600 }) }) };
  const run = (seconds, fps) =>
  {
    frame.realTime = seconds * TICKS_PER_SECOND;
    frame.fps = fps;
    return step.Execute(frame.realTime, frame.realTime, context);
  };
  return { prints, run, context };
}

test("the average is taken every quarter second and holds between, coloured by Carbon's thresholds", t =>
{
  const step = new TriStepRenderFps();
  const { prints, run } = harness(t, step);

  // The first frame averages at once: the next-calculation time starts at zero.
  assert.equal(run(0, 60), TriRenderStep.RS_OK);
  assert.equal(step._averageFPS, 60);
  assert.equal(prints[0][4], 0xff00ff00, "above 59.9 is green");

  run(0.1, 30);
  run(0.2, 30);
  assert.equal(step._averageFPS, 60, "the shown value holds between averages");

  run(0.25, 30);
  assert.equal(step._averageFPS, 30, "three frames of 30");
  assert.equal(prints[3][4], 0xffff9900, "above 29.5 is orange");

  run(0.5, 10);
  assert.equal(prints[4][4], 0xffff0000, "below that is red");
});

test("the text holds the build, resolution, frame, rate and counters, aligned in the inset viewport", t =>
{
  const step = new TriStepRenderFps();
  step.displayX = 10;
  step.displayY = 4;
  step._dpCount = { GetValue: () => 42 };
  const { prints, run, context } = harness(t, step);

  run(0, 60);

  const [ printContext, font, rect, flags, color, text ] = prints[0];
  assert.equal(printContext, context);
  assert.equal(font, TriDebugFont.TRI_DBG_FONT_LARGE);
  assert.deepEqual(rect, { left: 110, top: 204, right: 890, bottom: 796 });
  assert.equal(flags, TriDebugFontStyle.TRI_DFS_RIGHT | TriDebugFontStyle.TRI_DFS_BOTTOM);
  assert.equal(color, 0xff00ff00);
  const field = value => String(value).padStart(11);
  assert.equal(text, [
    ` Build Date: ${field("")}`,
    ` Build Time: ${field("")}`,
    `   Platform: ${field(GetEffectPathDefaults().platformName)}`,
    `     Flavor: ${field("release")}`,
    `Display Res: ${field("1280x720")}`,
    `      Frame: ${field(1234)}`,
    `        FPS: ${field("60.00")}`,
    `         MS: ${field("16.67")}`,
    ` Draw Calls: ${field(42)}`,
    ` Vert Count: ${field(9000)}`
  ].join("\n"));

  step.alignRight = false;
  step.alignBottom = false;
  run(0.1, 60);
  assert.equal(prints[1][3], 0);
});

test("a zero rate shows zero milliseconds, and a zero count prints empty under %.0d", t =>
{
  const step = new TriStepRenderFps();
  step._dpCount = null;
  const { prints, run } = harness(t, step);

  run(0, 0);
  assert.equal(step._averageMSPerFrame, 0);
  const lines = prints[0][5].split("\n");
  assert.equal(lines[7], `         MS: ${"0.00".padStart(11)}`);
  assert.equal(lines[8], ` Draw Calls: ${" ".repeat(11)}`);
});

test("the scene render driver creates its frame-statistics step (EveSpaceSceneRenderDriver.cpp:156)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();
  assert.equal(driver.fpsRenderer.constructor, TriStepRenderFps);
  driver.Destruct();
});
