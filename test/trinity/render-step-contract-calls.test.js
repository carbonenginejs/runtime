import test from "node:test";
import assert from "node:assert/strict";
import { ITr2Scene, ITr2MultiPassScene, ITr2VisualizationModeRenderer, Tr2RenderContext, Tr2RenderTarget, Tr2LineGraph } from "../../npm/dist/trinity/core/index.js";
import { Tr2Renderer } from "../../npm/dist/trinity/index.js";
import { TriRenderStep, TriStepRenderScene, TriStepRenderPass, TriStepSetVisualizationMode, TriStepRenderTexture, TriStepRenderLineGraph } from "../../npm/dist/trinity/renderJob/index.js";
import { BlueScriptCallback } from "../../npm/dist/blue/exposure/BlueScriptCallback.js";
import { StubContext, StubTarget } from "../support/stubContext.js";

for (const [Step, Receiver, property, method] of [
  [TriStepRenderScene, ITr2Scene, "scene", "Render"],
  [TriStepRenderPass, ITr2MultiPassScene, "scene", "RenderPass"],
  [TriStepSetVisualizationMode, ITr2VisualizationModeRenderer, "object", "SetVisualizationMode"]
])
{
  test(`${Step.name} requires ${method} on a present receiver`, () =>
  {
    const step = new Step();
    step[property] = new Receiver();
    step[property][method] = undefined;
    assert.throws(() => step.Execute(0, 0, new Tr2RenderContext()), TypeError);
  });

  test(`${Step.name} preserves its native absent-receiver branch`, () =>
  {
    assert.equal(new Step().Execute(0, 0, new Tr2RenderContext()), TriRenderStep.Result.RS_OK);
  });
}

test("render-pass observes termination and forwards pass/context", () =>
{
  const step = new TriStepRenderPass();
  const context = new Tr2RenderContext();
  const calls = [];
  step.scene = Object.assign(new ITr2MultiPassScene(), {
    RenderPass: (...args) => { calls.push(args); return ITr2MultiPassScene.RenderPassResult.PASS_RESULT_TERMINATE; }
  });
  step.passType = ITr2MultiPassScene.PassType.RP_DEPTH_PASS;
  assert.equal(step.Execute(0, 0, context), TriRenderStep.Result.RS_TERMINATE);
  assert.deepEqual(calls, [[step.passType, context]]);
});

test("render-texture requires the provider's GetTexture", () =>
{
  const step = new TriStepRenderTexture();
  step.texture = new Tr2RenderTarget();
  step.texture.GetTexture = undefined;
  assert.throws(() => step.Execute(0, 0, new Tr2RenderContext()), /GetTexture/);
});

test("render-texture skips a provider without a texture", t =>
{
  const step = new TriStepRenderTexture();
  const context = new Tr2RenderContext();
  t.mock.method(Tr2Renderer, "drawTexture", () => { throw new Error("Must not draw an absent texture"); });
  assert.equal(step.Execute(0, 0, context), TriRenderStep.Result.RS_OK);
  step.texture = new Tr2RenderTarget();
  assert.equal(step.Execute(0, 0, context), TriRenderStep.Result.RS_OK);
});

test("render-texture passes the borrowed texture to Tr2Renderer.drawTexture and preserves textureSize", t =>
{
  const context = StubContext();
  t.after(() => context.GetRenderContextAL().Destroy());
  const texture = StubTarget(64, 32);
  t.after(() => texture.Destroy());
  const provider = new Tr2RenderTarget();
  let getters = 0;
  provider.GetTexture = () => { getters++; return texture; };
  provider.GetWidth = () => { throw new Error("Not part of ITr2TextureProvider"); };
  provider.GetHeight = provider.GetWidth;
  const calls = [];
  // Carbon: Tr2Renderer::DrawTexture( renderContext, texture, tlTexCoord, brTexCoord ) (TriStepRenderTexture.cpp:56).
  t.mock.method(Tr2Renderer, "drawTexture", (...args) => { calls.push(args); return true; });
  const step = new TriStepRenderTexture();
  step.texture = provider;
  step.textureSize.set([7, 8]);
  assert.equal(step.Execute(0, 0, context), TriRenderStep.Result.RS_OK);
  assert.equal(getters, 2);
  assert.deepEqual(calls, [[context, texture, { tlTexCoord: step.tlTexCoord, brTexCoord: step.brTexCoord }]]);
  assert.deepEqual([...step.textureSize], [7, 8]);
});

test("render-texture's atlas branch draws from the cleared provider, throwing where Carbon dereferences null (TriStepRenderTexture.cpp:59-71; Carbon known defect CE-395)", t =>
{
  const windows = [];
  const atlas = {
    GetTexture: () => ({}),
    GetWidth: () => 256,
    GetHeight: () => 128,
    CalcSubTextureWindow: (tw, x, y, width, height) => { windows.push([ x, y, width, height ]); tw.set([ 0.25, 0.5, 0.125, 0.25 ]); }
  };
  t.mock.method(Tr2Renderer, "drawTexture", () => assert.fail("never reached: the provider is null"));
  const step = new TriStepRenderTexture();
  step.SetTexture__AtlasTexture(atlas);
  step.tlTexCoord.set([ 0.5, 0.5 ]);
  step.brTexCoord.set([ 1, 1 ]);
  assert.throws(() => step.Execute(0, 0, new Tr2RenderContext()), TypeError);
  assert.deepEqual(windows, [ [ 128, 64, 128, 64 ] ], "the sub-window is computed first, as Carbon does");
});

function graphStep()
{
  const graph = new Tr2LineGraph();
  graph.SetSize(2);
  graph.Add(12);
  // m_maxValue is the maximum the last Render drew (Tr2LineGraph.cpp:206-209); nothing renders here, so it is set.
  graph._maxValue = 12;
  // Tr2LineGraph's own Render is covered with its class; here the step's call to it is recorded.
  graph.rendered = [];
  graph.Render = (scale, context) => graph.rendered.push([ scale, context ]);
  const step = new TriStepRenderLineGraph();
  step.lineGraphs.push(graph);
  return step;
}

test("line-graph scaling requires a present Blue callback's CallVoid", () =>
{
  const step = graphStep();
  step.scaleChangeCallback = new BlueScriptCallback(() => {});
  step.scaleChangeCallback.CallVoid = undefined;
  assert.throws(() => step.Execute(0, 0, new Tr2RenderContext()), /CallVoid/);
});

test("line-graph scaling preserves function, Blue and absent callbacks, then renders each graph at the scale", () =>
{
  let called = 0;
  for (const callback of [() => called++, new BlueScriptCallback(() => called++), null])
  {
    const step = graphStep();
    step.scaleChangeCallback = callback;
    step.showLegend = false;
    const context = new Tr2RenderContext();
    assert.equal(step.Execute(0, 0, context), TriRenderStep.Result.RS_OK);
    assert.equal(step.scale, 0.05);
    assert.deepEqual(step.lineGraphs[0].rendered, [ [ 0.05, context ] ]);
  }
  assert.equal(called, 2);
});

test("the line-graph legend prints each name in its opaque colour and five labels up the right edge (TriStepRenderLineGraph.cpp:116-145)", t =>
{
  const step = graphStep();
  const graph = step.lineGraphs[0];
  graph.name = "fps";
  graph.color.set([ 0, 1, 0, 0.5 ]);
  const printed = [];
  const printf = Tr2Renderer.printfImmediate__XY;
  Tr2Renderer.printfImmediate__XY = (context, x, y, color, format, msg, ...args) => printed.push([ x, y, color, format, msg, ...args ]);
  t.after(() => { Tr2Renderer.printfImmediate__XY = printf; });
  const context = { GetViewport: () => ({ x: 0, y: 0, width: 200, height: 90, minZ: 0, maxZ: 1 }) };

  assert.equal(step.Execute(0, 0, context), TriRenderStep.Result.RS_OK);

  // TRI_DFS_LEFT is 0 and TRI_DFS_RIGHT 2 (ITr2DebugRenderer2.h:26-34); the scale is 0.05, so the labels run 0 to 20.
  assert.deepEqual(printed, [
    [ 2, 0, 0xff00ff00, 0, "fps" ],
    [ 180, 80, 0xffffffff, 2, "%d", 0 ],
    [ 180, 60, 0xffffffff, 2, "%d", 5 ],
    [ 180, 40, 0xffffffff, 2, "%d", 10 ],
    [ 180, 20, 0xffffffff, 2, "%d", 15 ],
    [ 180, 0, 0xffffffff, 2, "%d", 20 ]
  ]);
});
