// The Trinity index hands TriDevice its classes; PrepareResources reads Tr2Renderer from it.
import "../../npm/dist/trinity/index.js";
import { trinity } from "../../npm/dist/trinity/index.js";
import { StubTarget } from "../support/stubContext.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { ITr2Scene, ITr2MultiPassScene, ITr2VisualizationModeRenderer, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2VariableStore, Tr2VisibilityEvent, Tr2VisibilityResults, TriProjection } from "../../npm/dist/trinity/core/index.js";
import { ALResult, Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { Tr2RenderTarget } from "../../npm/dist/trinity/core/device/Tr2RenderTarget.js";
import { Tr2DepthStencil } from "../../npm/dist/trinity/core/device/Tr2DepthStencil.js";
import { DepthStencilFormat, PixelFormat, TextureType } from "../../npm/dist/trinityal/consts/index.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { Tr2RenderJobs, TriRenderJob, TriRenderStep, TriStepClear, TriStepCopyRenderTarget, TriStepEnableWireframeMode, TriStepGenerateMipMaps, TriStepPopDepthStencil, TriStepPopRenderTarget, TriStepPresentSwapChain, TriStepPushDepthStencil, TriStepPushRenderTarget, TriStepRemoteSync, TriStepResolve, TriStepRunJob, TriStepSetDepthStencil, TriStepSetProjection, TriStepSetRenderState, TriStepSetRenderTarget, TriStepSetStdRndStates, TriStepSetView, TriStepSetViewport, TriStepSetVisualizationMode } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepFilterVisibilityResults } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepPythonCB } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderEffect } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderObject } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderPass } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderScene } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderSceneDebug } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRunComputeShader } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepSetUpscalingContextID } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepSetDebugRenderer } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepSetVariableStore } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepUpdate } from "../../npm/dist/trinity/renderJob/index.js";
import { Tr2RenderNodeEffect } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepClearUav } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderAtlas } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderLineGraph } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderTexture } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepRenderDebug } from "../../npm/dist/trinity/renderJob/index.js";
import { TriStepToggleCubemap } from "../../npm/dist/trinity/renderJob/index.js";
import { Tr2LineGraph } from "../../npm/dist/trinity/core/line/Tr2LineGraph.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
const { fieldRow } = classRows(ClassInfo);


/**
 * A render context with Carbon's stub backend installed.
 *
 * There is no recording fallback any more: every abstraction-layer verb needs a
 * backend, and the stub is the one Carbon ships for the headless case. It keeps
 * real render-target and depth-stencil stacks and counts draws, so the
 * assertions that used to read the intent queue read it instead.
 */
function stubContext()
{
  const al = new Tr2RenderContextALStub();

  al.CreateDevice({ mode: { width: 64, height: 64 } });

  const context = new Tr2RenderContext();

  // SetRenderContextAL returns the AL, not the context; it does not chain.
  context.SetRenderContextAL(al);

  return context;
}

/**
 * A render target the stub backend accepts.
 *
 * The stub asks a bound target for IsValid/GetWidth/GetHeight when it derives a
 * viewport, so a bare {} no longer stands in - with no backend installed that
 * path was never reached.
 */
/** A real render target on the stub backend. */
function renderTarget(context, width = 64, height = 64)
{
  const target = new Tr2RenderTarget();
  const created = target.Create(width, height, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 1, 0, 0, TextureType.TEX_TYPE_2D, context);
  if (created !== ALResult.S_OK) throw new Error(`render target Create failed: ${created}`);
  return target;
}

function stubTarget()
{
  return StubTarget();
}

/**
 * A created render target and depth-stencil, prepared as the device tick would.
 * Preparation is gated on the main-thread context, so it gets the stub backend too.
 */
function preparedTargets(t, context)
{
  const main = Tr2RenderContext_GetMainThreadRenderContext(), previous = main.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  main.SetRenderContextAL(al);
  const target = renderTarget(context), depth = new Tr2DepthStencil();
  depth.Create(64, 64, DepthStencilFormat.DSFMT_D24S8, 1, 0, 0, context);
  target.PrepareResources();
  depth.PrepareResources();
  t.after(() =>
  {
    target.Destruct();
    depth.Destruct();
    main.SetRenderContextAL(previous);
  });
  return { target, depth };
}

function assertEquals(actual, expected, message)
{
  if (actual !== expected) throw new Error(message || `expected ${String(expected)}, got ${String(actual)}`);
}

class TestRenderStep extends TriRenderStep
{
  constructor(name, execute, events)
  {
    super();
    this.name = name;
    this.execute = execute;
    this.events = events;
  }

  BeginExecute(context)
  {
    this.events?.push(`begin:${this.name}`);
    this.beginContext = context;
  }

  Execute(realTime, simTime, context)
  {
    this.events?.push(`execute:${this.name}`);
    this.executeContext = context;
    return this.execute?.(this, context, realTime, simTime) ?? TriRenderJob.StepResult.RS_OK;
  }

  EndExecute(context)
  {
    this.events?.push(`end:${this.name}`);
    this.endContext = context;
  }
}


function step(name, execute, events = null)
{
  return new TestRenderStep(name, execute, events);
}

test("generated render steps enforce format-carbon inheritance through maintained parents", () =>
{
  assertEquals(new TriStepFilterVisibilityResults() instanceof TriRenderStep, true);
});

test("TriStepToggleCubemap applies Carbon's interior scene toggle", () =>
{
  const calls = [];
  const scene = {
    SetRenderBackgroundCubeMap(value)
    {
      calls.push(value);
    }
  };
  const toggle = new TriStepToggleCubemap();
  toggle.showCubemap = false;
  toggle._scene = scene;
  assertEquals(toggle.Execute(0, 0, null), TriRenderStep.RS_OK);
  assertEquals(calls.join(","), "false");

  toggle.showCubemap = true;
  toggle._scene = null;
  assertEquals(toggle.Execute(0, 0, null), TriRenderStep.RS_OK);
});

test("TriStepRemoteSync preserves its graph identity and fails unsupported browser synchronization", () =>
{
  const remote = new TriStepRemoteSync();
  remote.SetId(7);
  assertEquals(remote.GetId(), 7);
  assertEquals(remote.Execute(0, 0, null), TriRenderStep.RS_FAILED);
  assertEquals(fieldRow(TriStepRemoteSync, "id"), null);
  assertEquals(getRegisteredConstructor("TriStepRemoteSync"), TriStepRemoteSync);
});

test("portable generated render steps initialize and emit backend-neutral work", () =>
{
  const context = stubContext();
  const events = [];
  const scene = Object.assign(new ITr2Scene(), {
    Render: value => events.push(["scene", value]),
    RenderDebugInfo: value => events.push(["debug", value])
  });
  const multiPassScene = Object.assign(new ITr2MultiPassScene(), {
    RenderPass: (pass, value) => { events.push(["pass", pass, value]); return 1; }
  });

  const renderScene = new TriStepRenderScene();
  renderScene.scene = scene;
  assertEquals(renderScene.Execute(0, 0, context), TriRenderStep.RS_OK);

  const renderDebug = new TriStepRenderSceneDebug();
  renderDebug.scene = scene;
  assertEquals(renderDebug.Execute(0, 0, context), TriRenderStep.RS_OK);

  const renderPass = new TriStepRenderPass();
  renderPass.scene = multiPassScene;
  renderPass.passType = TriStepRenderPass.PassType.RP_DEPTH_PASS;
  assertEquals(renderPass.Execute(0, 0, context), TriRenderStep.RS_TERMINATE);

  // TriStepRenderObject does its own work now (Carbon cpp:42-70): it owns four
  // accumulators, collects the renderable into them and submits one per enabled
  // type. The stub records which types it was asked for.
  const collectedTypes = [];
  const renderObject = new TriStepRenderObject();
  renderObject.renderable = {
    GetPerObjectData: () => ({ name: "per-object" }),
    GetBatches: (_accumulator, batchType) => collectedTypes.push(batchType)
  };
  assertEquals(renderObject.renderOpaque, true);
  renderObject.Execute(0, 0, context);
  assertEquals(collectedTypes.join(","), "0,1,2,4");

  // TriStepRenderEffect blits through the renderer's one Tr2Blitter (Tr2Renderer.cpp:25), which exists once the
  // renderer has prepared its device resources (cpp:1283-1291). The shader buffer must be
  // applied BEFORE the draw (Carbon cpp:34-38), because the draw runs every pass
  // and each one reads whatever the buffer bound.
  const effectOrder = [];
  Tr2Renderer.prepareDeviceResources();
  const renderEffect = new TriStepRenderEffect();
  // The draw attempt is the blitter asking IsGood; it still comes after the buffer.
  renderEffect.effect = { name: "effect", IsGood: () => { effectOrder.push("draw"); return false; }, GetShaderStateInterface: () => null };
  renderEffect.shaderBuffer = { ApplyBuffer: () => effectOrder.push("buffer") };
  renderEffect.Execute(0, 0, context);
  assertEquals(effectOrder.join(","), "buffer,draw");

  const compute = new TriStepRunComputeShader();
  // A material with no shader resolved: Tr2Renderer.runComputeShader binds
  // nothing and dispatches nothing, and the step still reports RS_OK.
  compute.effect = { name: "compute", IsGood: () => false, GetShaderStateInterface: () => null };
  compute.groupDimX = 2;
  compute.groupDimY = 3;
  compute.groupDimZ = 4;
  assertEquals(compute.Execute(0, 0, context), TriRenderStep.RS_OK);

  const update = new TriStepUpdate();
  update.SetUpdateable({ Update: (realTime, simTime) => events.push(["update", realTime, simTime]) });
  update.Execute(5, 6, context);

  const upscaling = new TriStepSetUpscalingContextID();
  assertEquals(upscaling.upscalingContextID, 0xffffffff);
  assertEquals(Tr2Renderer.GetUpscalingContextID(), 0xffffffff);
  upscaling.upscalingContextID = 7;
  assertEquals(upscaling.Execute(0, 0, context), TriRenderStep.RS_OK);
  assertEquals(Tr2Renderer.GetUpscalingContextID(), 7);
  upscaling._Destructor();
  assertEquals(Tr2Renderer.GetUpscalingContextID(), 0xffffffff);

  // Four RenderBatches submissions from TriStepRenderObject, each walked by
  // Trinity over an accumulator the stand-in renderable left EMPTY - so the
  // backend, which is handed draws and never a batch, drew nothing. (This
  // used to read 4, when the stub counted accumulators it was wrongly handed.)
  assertEquals(context.GetRenderContextAL().GetDrawCount(), 0);
  assertEquals(events[0][0], "scene");
  assertEquals(events.at(-1).join(","), "update,5,6");
});

test("Tr2RenderNodeEffect groups Carbon source bindings and named outputs", () =>
{
  const node = new Tr2RenderNodeEffect();
  const source = stubTarget();
  assertEquals(node.AddSource("MainMap", source), true);
  assertEquals(node.AddSource("DepthMap", source, "Depth"), true);
  assertEquals(node.AddSource("SecondDepthMap", source, "Depth"), true);
  assertEquals(node.sources.length, 1);
  assertEquals(node.sources[0].params.length, 3);
  assertEquals(node.sources[0].outputNames.join(","), "Depth");
  assertEquals(node.sources[0].outputs.length, 1);
  assertEquals(node.sources[0].params[1].outputIndex, 0);
  assertEquals(node.sources[0].params[2].outputIndex, 0);
  assertEquals(node.inputNodes.length, 3);
  assertEquals(node.AddSource("Invalid", null), false);

  // CE-420, fixed: Carbon never assigns outputIndex (Tr2RenderNodeEffect.cpp:117-143), so a second named output of
  // the same source would keep index 0 and bind the first output; ours gives it its own.
  assertEquals(node.AddSource("NormalMap", source, "Normal"), true);
  assertEquals(node.sources[0].outputNames.join(","), "Depth,Normal");
  assertEquals(node.sources[0].outputs.length, 2);
  assertEquals(node.sources[0].params[3].outputIndex, 1);
});

test("portable generated resource steps initialize and emit render intents", () =>
{
  const context = stubContext();
  // TriStepClearUav.cpp:31-34 clears m_buffer->GetGpuBuffer( 0 ), and nothing when that is null.
  const gpuBuffer = {};
  let firstBuffer = gpuBuffer;
  const buffer = { GetGpuBuffer: index => (index === 0 ? firstBuffer : null) };
  const cleared = [];
  context.ClearUav = (...args) => { cleared.push(args); };
  const clear = new TriStepClearUav();
  clear.buffer = buffer;
  clear.clearWithFloat = true;
  clear.floatValue.set([0.25, 0.5, 0.75, 1]);
  assertEquals(clear.Execute(0, 0, context), TriRenderStep.RS_OK);
  assertEquals(cleared.length, 1);
  assertEquals(cleared[0][0], gpuBuffer);
  assertEquals(cleared[0][1], clear.floatValue);
  assertEquals(cleared[0][2], true);
  firstBuffer = null;
  assertEquals(clear.Execute(0, 0, context), TriRenderStep.RS_OK);
  assertEquals(cleared.length, 1);
  delete context.ClearUav;

  // TriStepRenderAtlas.cpp:35-102: each used area is four border quads in the border colour, each free area a quad
  // at 0.6 of the free colour and an inset quad in the free colour, in units of the atlas size.
  const atlas = {
    GetWidth: () => 64, GetHeight: () => 32, GetMargin: () => 2,
    GetUsedAreas: () => [ { left: 8, top: 4, right: 24, bottom: 20 } ],
    GetFreeAreas: () => [ { left: 0, top: 0, right: 8, bottom: 8 } ]
  };
  const renderAtlas = new TriStepRenderAtlas();
  renderAtlas.SetAtlas(atlas);
  const quads = [];
  const drawScreenQuadRect = Tr2Renderer.drawScreenQuadRect;
  Tr2Renderer.drawScreenQuadRect = (ctx, effect, tl, br) => { quads.push([ ...tl, ...br ]); return true; };
  try
  {
    assertEquals(renderAtlas.Execute(0, 0, context), TriRenderStep.RS_OK);
    assertEquals(quads.length, 4);
    assert.deepEqual(quads[0], [ 8 / 64, 4 / 32, 10 / 64, 18 / 32 ]);
    assert.deepEqual(Array.from(Tr2VariableStore.globalStore().FindVariable("simpleOutColour").GetValue()), [ 1, 1, 0, 1 ]);

    renderAtlas.showFree = true;
    renderAtlas.showUsed = false;
    quads.length = 0;
    renderAtlas.Execute(0, 0, context);
    assert.deepEqual(quads, [ [ 0, 0, 8 / 64, 8 / 32 ], [ 2 / 64, 2 / 32, 6 / 64, 6 / 32 ] ]);
  }
  finally
  {
    Tr2Renderer.drawScreenQuadRect = drawScreenQuadRect;
  }
  assertEquals(renderAtlas.atlas, atlas);

  const graph = new Tr2LineGraph();
  graph.SetSize(2);
  graph.Add(12);
  graph.Add(3);
  // m_maxValue is the maximum the last Render drew (Tr2LineGraph.cpp:206-209); nothing renders here, so it is set.
  graph._maxValue = 12;
  let scaleChanges = 0;
  const renderGraphs = new TriStepRenderLineGraph();
  renderGraphs.lineGraphs.push(graph);
  renderGraphs.scaleChangeCallback = () => scaleChanges++;
  const rendered = [];
  graph.Render = scale => rendered.push(scale);
  renderGraphs.showLegend = false;
  assertEquals(renderGraphs.Execute(0, 0, context), TriRenderStep.RS_OK);

  // The scale is derived first, then each graph renders at it (TriStepRenderLineGraph.cpp:52-115).
  assertEquals(renderGraphs.scale, 0.05);
  assertEquals(scaleChanges, 1);
  assert.deepEqual(rendered, [ 0.05 ]);

  // TriStepRenderTexture blits through Tr2Blitter now. This context has no
  // backend installed, so the blitter cannot make its vertex buffer and reports
  // failure - and Carbon's ClearIfFail then clears to failClearColor rather
  // than leaving whatever was underneath (cpp:41-48). The clear is the evidence
  // the step ran the real path.
  const texture = renderTarget(context, 64, 32);
  const renderTexture = new TriStepRenderTexture();
  renderTexture.SetTexture__TextureProvider(texture);
  renderTexture.Execute(0, 0, context);
  assertEquals(renderTexture.textureSize[0], 0);
  assertEquals(renderTexture.textureSize[1], 0);

  // The blit itself cannot run against the stub - no vertex buffer - so
  // ClearIfFail clears, which is Carbon's own behaviour for a failed blit.
  assertEquals(context.GetRenderContextAL().GetClearCount() > 0, true);
});

test("TriStepFilterVisibilityResults applies Carbon event and object masks", () =>
{
  const input = new Tr2VisibilityResults();
  const output = new Tr2VisibilityResults();
  const excluded = {};
  const kept = {};
  const event = (eventType, userData) => Object.assign(new Tr2VisibilityEvent(), { eventType, userData });
  input.AddVisibilityEvent(event(1, excluded));
  input.AddVisibilityEvent(event(1, kept));
  input.AddVisibilityEvent(event(2, null));
  const filter = TriStepFilterVisibilityResults.from({
    inputResults: input,
    outputResults: output,
    eventFilter: 1,
    filterType: TriStepFilterVisibilityResults.FilterType.EXCLUDE_OBJECTS_IN_LIST
  });
  filter.objects.push(excluded);
  assertEquals(filter.Execute(), TriRenderStep.RS_OK);
  assertEquals(output.GetNumVisibilityEvents(), 1);
  assertEquals(output.GetEvents()[0].userData, kept);

  filter.filterType = TriStepFilterVisibilityResults.FilterType.ONLY_OBJECTS_IN_LIST;
  filter.Execute();
  assertEquals(output.GetNumVisibilityEvents(), 1);
  assertEquals(output.GetEvents()[0].userData, excluded);
});

test("TriStepRenderDebug queues its commands and draws them through Carbon's renderers (TriStepRenderDebug.cpp:54-92)", () =>
{
  const debug = new TriStepRenderDebug();
  debug.DrawLine([0, 0, 0], 0xffffffff, [1, 0, 0], 0xff00ff00);
  debug.DrawBox([-1, -1, -1], [1, 1, 1], 0xffffffff);
  debug.DrawCylinder([0, 0, 1], [0, 0, 0], 0.5, 4, 0xffffffff);
  debug.DrawCone([0, 0, 1], [0, 0, 0], 0.5, 4, 0xffffffff);
  debug.Print2D(10, 20, 0xffffffff, "screen");
  debug.Print3D([1, 2, 3], 0xff0000ff, "world");
  assertEquals(debug.lineSet.vertices.length, 106);
  // Printf( x, y, color, msg ) queues a 1024 by 512 rectangle at x, y (cpp:139-152).
  assertEquals(debug._textRenderer._entries[0].text, "screen");
  assert.deepEqual(debug._textRenderer._entries[0].rect, { left: 10, top: 20, right: 1034, bottom: 532 });
  assertEquals(debug.text3d[0].position.join(","), "1,2,3");

  const context = stubContext();
  context.GetEffectStateManager().SetViewport({ x: 0, y: 0, width: 64, height: 64, minZ: 0, maxZ: 1 });
  assertEquals(debug.Execute(0, 0, context), TriRenderStep.RS_OK);

  // autoClear empties every queue (cpp:88-91, :232-238).
  assertEquals(debug.lineSet.vertices.length, 0);
  assertEquals(debug._textRenderer._entries.length, 0);
  assertEquals(debug.text3d.length, 0);
});

test("TriStepRenderDebug is Carbon's ITr2DebugRenderer: points, one-colour lines, axes and formatted text", () =>
{
  const debug = new TriStepRenderDebug();
  // DrawPointCloud writes each point as three floats and a white colour (TriStepRenderDebug.cpp:94-117).
  debug.DrawPointCloud(2, Float32Array.of(1, 2, 3, 9, 4, 5, 6, 9), 16);
  assert.deepEqual(Array.from(debug._dataFloat32.subarray(0, 3)), [ 1, 2, 3 ]);
  assertEquals(debug._dataUint32[3], 0xffffffff);
  assert.deepEqual(Array.from(debug._dataFloat32.subarray(4, 7)), [ 4, 5, 6 ]);
  assertEquals(debug._numPrimitives, 2);
  assertEquals(debug._curData, 32);

  debug.DrawLine__Color([ 0, 0, 0 ], [ 1, 0, 0 ]);
  debug.DrawAxes(new Float32Array([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1 ]), 2);
  assertEquals(debug.lineSet.vertices.length, 8);
  assert.deepEqual(Array.from(debug.lineSet.vertices[3].pos), [ 7, 0, 0 ], "the x axis ends scale units along x from the origin");

  // The Printf overloads take their arguments as Carbon's varargs do (cpp:139-180).
  debug.Printf__XY(3, 4, 0xffffffff, "%d of %d", 1, 2);
  assertEquals(debug._textRenderer._entries[0].text, "1 of 2");
  debug.Printf__Pos([ 0, 0, 0 ], 0xffffffff, "at %s", "origin");
  assertEquals(debug.text3d[0].message, "at origin");
});

test("TriStepRenderDebug reproduces CE-430 and CE-431 in the text it queues", () =>
{
  const debug = new TriStepRenderDebug();
  // CE-430: w and h are the rectangle's right and bottom, and the colour and format trade places (cpp:220-224).
  debug.Print2Df(1, 2, 30, 40, 5, 0xff00ff00, "box");
  const entry = debug._textRenderer._entries[0];
  assert.deepEqual(entry.rect, { left: 1, top: 2, right: 30, bottom: 40 });
  assertEquals(entry.format, 0xff00ff00);
  // CE-431: the caller's text is the format string, read with no arguments (cpp:150, :159, :171).
  debug.Print2D(0, 0, 0xffffffff, "100%%");
  assertEquals(debug._textRenderer._entries[1].text, "100%");
  assert.throws(() => debug.Print3D([0, 0, 0], 0xffffffff, "%d"), /Missing CcpLog argument/);
});

test("callback, debug-renderer, and variable-store steps preserve Carbon behavior", () =>
{
  const context = stubContext();
  let callbackCount = 0;
  const callback = new TriStepPythonCB();
  callback.SetCallback(() => callbackCount++);
  assertEquals(callback.Execute(0, 0, context), TriRenderStep.RS_OK);
  assertEquals(callbackCount, 1);
  callback.SetCallback(() => { throw new Error("callback failed"); });
  // Carbon reports the failure (TriStepPythonCB.cpp:31-35); it is logged as an error with its stack.
  const reports = [];
  const sink = (channel, type, userData, message) => reports.push(message);
  CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
  try { assertEquals(callback.Execute(0, 0, context), TriRenderStep.RS_OK); }
  finally { CcpLog.UnregisterLogEcho(sink); }
  assertEquals(reports.length, 1);
  assert.match(reports[0], /TriStepPythonCB: Callback failed! Error: callback failed/);
  assert.match(reports[0], /render-job\.test\.js/, "the stack is logged");
  assertEquals(context.GetDiagnostics().at(-1).type, "callback-error");
  assertEquals(context.GetDiagnostics().at(-1).error.message, "callback failed");

  const renderer = { name: "debug" };
  const debug = new TriStepSetDebugRenderer();
  debug.renderer = renderer;
  debug.Execute(0, 0, context);
  // The step makes its renderer Trinity's g_debugRenderer (TriStepSetDebugRenderer.cpp:25-30).
  assertEquals(trinity.GetDebugRenderer(), renderer);
  trinity.SetDebugRenderer(null);

  const variable = new TriStepSetVariableStore();
  variable.SetName("renderStepTestValue");
  const input = [1, 2, 3];
  variable.SetValue(input);
  input[0] = 9;
  // Carbon known defect: GetValue reads every value type back as None (TriStepSetVariableStore_Blue.cpp:47-51, TODO).
  assertEquals(variable.GetValue(), null);
  assertEquals(variable.Execute(0, 0, context), TriRenderStep.RS_OK);
  assertEquals(Tr2VariableStore.globalStore().FindVariable("renderStepTestValue").GetValue()[0], 1, "SetValue copies its array");
  assertEquals(Tr2VariableStore.globalStore().FindVariable("renderStepTestValue").GetValue()[2], 3);
});

test("TriRenderJob exposes the ordered Carbon graph contract", () =>
{
  const job = new TriRenderJob();
  assertEquals(job.status, TriRenderJob.Status.RJ_INIT);
  assertEquals(job.enabled, true);
  assertEquals(job.stackGuard, true);
  assertEquals(Array.isArray(job.steps), true);
  assertEquals(VarEntry.typeNameOf(fieldRow(TriRenderJob, "steps")), "list");
  assertEquals(fieldRow(TriRenderJob, "steps").edgeType[0], "TriRenderStep");
  assertEquals(getRegisteredConstructor("TriRenderJob"), TriRenderJob);
  assertEquals(TriRenderJob.RJ_DONE, TriRenderJob.Status.RJ_DONE);
  assertEquals(TriRenderStep.RS_IN_PROGRESS, TriRenderStep.Result.RS_IN_PROGRESS);
});

test("TriRenderJob snapshots steps and preserves the in-progress cursor", () =>
{
  const context = stubContext();
  const events = [];
  const job = new TriRenderJob();
  let attempts = 0;
  const yielding = step("yield", () => ++attempts === 1 ? TriRenderJob.StepResult.RS_IN_PROGRESS : TriRenderJob.StepResult.RS_OK, events);
  const tail = step("tail", null, events);
  const disabledStep = step("disabled");
  disabledStep.enabled = false;
  job.steps.push(null, disabledStep, yielding, tail);

  assertEquals(job.Run(1, 2, context), TriRenderJob.Status.RJ_IN_PROGRESS);
  assertEquals(events.join(","), "begin:yield,execute:yield,end:yield");
  assertEquals(job.Run(3, 4, context), TriRenderJob.Status.RJ_DONE);
  assertEquals(events.join(","), "begin:yield,execute:yield,end:yield,begin:yield,execute:yield,end:yield,begin:tail,execute:tail,end:tail");
  assertEquals(yielding.executeContext, context);

  const snapshotEvents = [];
  const snapshotJob = new TriRenderJob();
  const late = step("late", null, snapshotEvents);
  snapshotJob.steps.push(step("mutate", () => { snapshotJob.steps.push(late); }, snapshotEvents));
  snapshotJob.Run(0, 0, context);
  assertEquals(snapshotEvents.includes("execute:late"), false);
  snapshotJob.Run(0, 0, context);
  assertEquals(snapshotEvents.includes("execute:late"), true);
});

test("TriRenderJob preserves Carbon status mappings and disabled stale status", () =>
{
  const context = stubContext();
  for (const [result, expected] of [
    [TriRenderJob.StepResult.RS_OK, TriRenderJob.Status.RJ_DONE],
    [TriRenderJob.StepResult.RS_TERMINATE, TriRenderJob.Status.RJ_DONE],
    [TriRenderJob.StepResult.RS_FAILED, TriRenderJob.Status.RJ_FAILED],
    [TriRenderJob.StepResult.RS_IN_PROGRESS, TriRenderJob.Status.RJ_IN_PROGRESS]
  ])
  {
    const job = new TriRenderJob();
    job.steps.push(step("result", () => result));
    assertEquals(job.Run(0, 0, context), expected);
  }

  const disabled = new TriRenderJob();
  disabled.status = TriRenderJob.Status.RJ_IN_PROGRESS;
  disabled.enabled = false;
  assertEquals(disabled.Run(0, 0, context), TriRenderJob.Status.RJ_DONE);
  assertEquals(disabled.status, TriRenderJob.Status.RJ_IN_PROGRESS);
});

test("nested render jobs share one executor and preserve both cursors", () =>
{
  const context = stubContext();
  const child = new TriRenderJob();
  let childAttempts = 0;
  const childStep = step("child", (_step, received) =>
  {
    assertEquals(received, context);
    return ++childAttempts === 1 ? TriRenderJob.StepResult.RS_IN_PROGRESS : TriRenderJob.StepResult.RS_OK;
  });
  child.steps.push(childStep);
  const nested = new TriStepRunJob();
  nested.SetRenderJob(child);
  const parent = new TriRenderJob();
  parent.steps.push(nested, step("parent-tail"));

  assertEquals(parent.Run(0, 0, context), TriRenderJob.Status.RJ_IN_PROGRESS);
  assertEquals(child.status, TriRenderJob.Status.RJ_IN_PROGRESS);
  assertEquals(parent.Run(0, 0, context), TriRenderJob.Status.RJ_DONE);
  assertEquals(child.status, TriRenderJob.Status.RJ_DONE);
  assertEquals(childAttempts, 2);
});

test("render-job stack guards diagnose and deterministically unwind", () =>
{
  const context = stubContext();
  const yielding = new TriRenderJob();
  yielding.steps.push(step("push", (_step, ctx) =>
  {
    ctx.PushRenderTarget({});
    ctx.PushDepthStencil({});
    return TriRenderJob.StepResult.RS_IN_PROGRESS;
  }));
  yielding.Run(0, 0, context);
  assertEquals(context.GetStackSizeRT(), 0);
  assertEquals(context.GetStackSizeDS(), 0);
  assertEquals(context.GetDiagnostics().filter(item => item.type === "stack-repair").length, 2);

  context.ClearDiagnostics();
  context.PushRenderTarget({ baseline: true });
  const underflow = new TriRenderJob();
  underflow.steps.push(step("pop", (_step, ctx) => { ctx.PopRenderTarget(); }));
  underflow.Run(0, 0, context);
  assertEquals(context.GetDiagnostics().some(item => item.type === "stack-underflow"), true);

  const throwingContext = stubContext();
  const events = [];
  const throwing = new TriRenderJob();
  throwing.steps.push(step("throw", (_step, ctx) =>
  {
    ctx.PushDepthStencil({});
    throw new Error("boom");
  }, events));
  let error = null;
  try { throwing.Run(0, 0, throwingContext); }
  catch (caught) { error = caught; }
  assertEquals(error?.message, "boom");
  assertEquals(events.at(-1), "end:throw");
  assertEquals(throwing.status, TriRenderJob.Status.RJ_FAILED);
  assertEquals(throwingContext.GetStackSizeDS(), 0);
});

test("Carbon push/pop steps mutate only backend-neutral context intent stacks", t =>
{
  const context = stubContext();
  const { target, depth } = preparedTargets(t, context);
  const pushRT = new TriStepPushRenderTarget();
  pushRT.renderTarget = target;
  pushRT.slot = 0;
  const pushDS = new TriStepPushDepthStencil();
  pushDS.depthStencil = depth;
  const job = new TriRenderJob();
  job.steps.push(pushRT, pushDS, new TriStepPopDepthStencil(), new TriStepPopRenderTarget());
  assertEquals(job.Run(0, 0, context), TriRenderJob.Status.RJ_DONE);
  assertEquals(context.GetStackSizeRT(), 0);
  assertEquals(context.GetStackSizeDS(), 0);
});

test("P0 render steps preserve Carbon null rules and emit backend-neutral intents", t =>
{
  const context = stubContext();
  const { target, depth } = preparedTargets(t, context);
  const viewport = {};
  const projection = new TriProjection();
  projection.PerspectiveFov(0.9, 1.6, 1, 100);

  const setRT = new TriStepSetRenderTarget();
  assertEquals(setRT instanceof TriRenderStep, true);

  // The backend owns the binding now, and CreateDevice bound a back buffer at
  // slot 0 - so "no-op" cannot mean "slot 0 is null" any more. Watch the
  // backend instead: an uninitialised step must not touch it at all.
  const al = context.GetRenderContextAL();
  let binds = 0;
  const bind = al.SetRenderTarget.bind(al);
  al.SetRenderTarget = (slot, value) => { binds++; return bind(slot, value); };
  setRT.Execute(0, 0, context);
  assertEquals(binds, 0, "null render target is a no-op");
  setRT.renderTarget = target;
  setRT.Execute(0, 0, context);
  assertEquals(context.GetRenderTarget(0).Equals(target.GetRenderTarget()), true);

  const setDS = new TriStepSetDepthStencil();
  setDS.Execute(0, 0, context);
  assertEquals(context.GetDepthStencil(), null, "no depth stencil clears the binding");
  setDS.SetDepthStencil(depth);
  setDS.Execute(0, 0, context);
  assertEquals(context.GetDepthStencil().Equals(depth.GetDepthStencil()), true);

  const setViewport = new TriStepSetViewport();
  setViewport.Execute(0, 0, context);
  // No viewport set means full screen, which now RESOLVES against the bound
  // target rather than deferring as its own intent.
  assertEquals(context.GetEffectStateManager().GetViewport().width, 64);
  setViewport.viewport = { x: 0, y: 0, width: 64, height: 32 };
  setViewport.Execute(0, 0, context);
  // The step authors through the state manager, which normalises the six
  // members and derives the device viewport the context is handed - so the
  // context no longer holds the caller's own object.
  assertEquals(context.GetEffectStateManager().GetViewport().width, 64);
  assertEquals(context.GetViewport().height, 32);

  const setProjection = TriStepSetProjection.from({ projection });
  setProjection.Execute(0, 0, context);
  assertEquals(
    Array.from(Tr2Renderer.GetProjectionTransform()).join(","),
    Array.from(projection.transform).join(",")
  );
});

test("TriStepClear preserves raw defaults and color clamps", () =>
{
  const context = stubContext();
  const clear = new TriStepClear();
  assertEquals(clear.color.join(","), "0,0,0,1");
  assertEquals(clear.isColorCleared, true);
  assertEquals(clear.isDepthCleared, true);
  assertEquals(clear.isStencilCleared, false);

  clear.color.set([-1, 0.25, 2, 4]);
  clear.depth = 0.5;
  clear.stencil = 7;
  clear.isStencilCleared = true;

  // The clamp is the step's, so read what the step hands the backend.
  let cleared = null;
  const al = context.GetRenderContextAL();
  al.Clear = (options) => { cleared = options; return ALResult.S_OK; };
  assertEquals(clear.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  assertEquals(Array.from(cleared.color).join(","), "0,0.25,1,1");
  assertEquals(cleared.depth, 0.5);
  assertEquals(cleared.stencil, 7);
  assertEquals(cleared.clearColor && cleared.clearDepth && cleared.clearStencil, true);
});

test("TriStepSetView gives view precedence and updates camera before emitting intent", () =>
{
  const context = stubContext();
  let cameraUpdates = 0;
  const viewTransform = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1 ];
  const cameraTransform = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 5, 6, 1 ];
  const view = { GetTransform: () => viewTransform };
  const camera = {
    Update(time, aspectRatio, realTime) { cameraUpdates++; this.time = time; this.aspectRatio = aspectRatio; this.realTime = realTime; },
    // EveCamera.GetViewMatrix answers its TriView, whose transform is the matrix (TriStepSetView.cpp:31).
    GetViewMatrix: () => ({ GetTransform: out => { out.set(cameraTransform); return out; } })
  };
  const setView = new TriStepSetView();
  setView.SetViewCameraParent(view, camera);
  setView.Execute(0, 12, context);
  assertEquals(cameraUpdates, 0);
  assertEquals(Array.from(Tr2Renderer.GetViewTransform()).join(), viewTransform.join());
  setView.SetViewCameraParent(null, camera);
  setView.Execute(0, 13, context);
  assertEquals(cameraUpdates, 1);
  assertEquals(camera.time, 13);
  assertEquals(camera.aspectRatio, 1);
  assertEquals(camera.realTime, 0);
  assertEquals(Array.from(Tr2Renderer.GetViewTransform()).join(), cameraTransform.join());
});

test("Tr2StepExecuteRenderNode clears the destination's texture through the effect state manager (Tr2StepExecuteRenderNode.cpp:54-61)", async () =>
{
  const { Tr2StepExecuteRenderNode } = await import("../../npm/dist/trinity/renderJob/step/Tr2StepExecuteRenderNode.js");
  const texture = { name: "destination texture" };
  const calls = [];
  const esm = {
    SetRenderTarget: (slot, target) => { calls.push([ "target", slot, target ]); return true; },
    SetDepthStencilBuffer: depth => { calls.push([ "depth", depth ]); return true; },
    SetFullScreenViewport: () => { calls.push([ "viewport" ]); }
  };
  const context = { GetEffectStateManager: () => esm, Clear: options => { calls.push([ "clear", options.clearColor, options.clearDepth ]); } };
  const step = new Tr2StepExecuteRenderNode();
  step.destinationTarget = { isValid: true, GetRenderTarget: () => texture };
  step.clearTargetOnFailure = true;
  assertEquals(step.Execute(0, 0, context), TriRenderStep.Result.RS_OK);
  assertEquals(calls[0][2], texture);
  assertEquals(JSON.stringify(calls), JSON.stringify([ [ "target", 0, texture ], [ "depth", null ], [ "viewport" ], [ "clear", true, false ] ]));
});

test("render-state steps preserve Carbon enums and ignored backend results", () =>
{
  const context = stubContext();

  const state = new TriStepSetRenderState();
  state.SetStateAndValue(7, 42);
  assertEquals(state.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);

  const standard = new TriStepSetStdRndStates();
  assertEquals(standard.renderingMode, TriStepSetStdRndStates.RM_OPAQUE);
  assertEquals(TriStepSetStdRndStates.RenderingMode.RM_PREPASS_COLOR, 13);
  standard.SetState(TriStepSetStdRndStates.RM_FULLSCREEN);
  standard.SetState(TriStepSetStdRndStates.RM_COUNT);
  assertEquals(standard.renderingMode, TriStepSetStdRndStates.RM_FULLSCREEN);
  assertEquals(standard.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);

  const wireframe = new TriStepEnableWireframeMode();
  wireframe.enableWireframe = true;
  assertEquals(wireframe.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  // apply-standard-states goes to the state manager that owns it. It used to
  // record, and the planner then FAILED on it - "requires a WebGPU
  // pipeline-state translator" - so the intent was fatal, not merely spare.
  // SetRenderState reaches the backend; wireframe goes to the state manager
  // that owns it, exactly as Carbon's TriStepEnableWireframeMode does
  // (renderContext.m_esm.SetWireframeRendering). No backend honours the flag
  // yet - the state manager says so - but the toggle is observable rather than
  // silently lost, which is the whole point.
  assertEquals(context.GetEffectStateManager().IsWireframeRendering(), true);

  const calls = [];
  const executor = {
    SetRenderState: (...args) => { calls.push(["state", ...args]); return false; },
    ApplyStandardStates: (...args) => { calls.push(["standard", ...args]); return false; },
    SetWireframeRendering: (...args) => { calls.push(["wireframe", ...args]); return false; }
  };
  assertEquals(state.Execute(0, 0, executor), TriRenderJob.StepResult.RS_OK);
  assertEquals(standard.Execute(0, 0, executor), TriRenderJob.StepResult.RS_OK);
  assertEquals(wireframe.Execute(0, 0, executor), TriRenderJob.StepResult.RS_OK);
  assertEquals(JSON.stringify(calls), JSON.stringify([["state", 7, 42], ["standard", 8], ["wireframe", true]]));
});

test("TriStepSetVisualizationMode remains a CPU object-graph command", () =>
{
  const calls = [];
  const object = Object.assign(new ITr2VisualizationModeRenderer(), { SetVisualizationMode: mode => { calls.push(mode); return false; } });
  const step = new TriStepSetVisualizationMode();
  assertEquals(step.Execute(), TriRenderJob.StepResult.RS_OK);
  step.SetObject(object);
  step.SetVisualizationMode(5);
  assertEquals(step.Execute(), TriRenderJob.StepResult.RS_OK);
  assertEquals(calls.join(","), "5");
  assertEquals(step instanceof TriRenderStep, true);
});

test("an observed depth-stencil failure stops the shared render job", () =>
{
  const context = stubContext();
  context.SetDepthStencil = () => ALResult.E_FAIL;
  let tailRuns = 0;
  const job = new TriRenderJob();
  job.steps.push(new TriStepSetDepthStencil(), step("tail", () => { tailRuns++; }));
  assertEquals(job.Run(0, 0, context), TriRenderJob.Status.RJ_FAILED);
  assertEquals(tailRuns, 0);
});

test("resolve, mipmap, and present steps preserve Carbon result observation rules", () =>
{
  // Carbon's steps act on the render target's TEXTURE (TriStepResolve.cpp:13-33,
  // TriStepGenerateMipMaps.cpp:15-22): Resolve, then GenerateMipMaps on it.
  const context = stubContext();
  const source = renderTarget(context);
  const destination = renderTarget(context);
  const resolve = new TriStepResolve();
  resolve.destination = destination;
  resolve.source = source;
  resolve.generateMipmap = true;
  const mipped = [];
  destination.GetRenderTarget().GenerateMipMaps = rc => { mipped.push(rc); return ALResult.S_OK; };
  assertEquals(resolve.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  assertEquals(mipped.length, 1, "the destination's mips regenerate after the resolve");
  assertEquals(mipped[0], context);

  source.GetRenderTarget().Resolve = () => ALResult.E_FAIL;
  assertEquals(resolve.Execute(0, 0, context), TriRenderJob.StepResult.RS_FAILED);

  // An invalid operand is a no-op, not a failure.
  destination.Destroy();
  assertEquals(resolve.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);

  const mips = new TriStepGenerateMipMaps();
  assertEquals(mips.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  const target = renderTarget(context);
  let generated = 0;
  target.GetRenderTarget().GenerateMipMaps = () => { generated += 1; return ALResult.S_OK; };
  mips.renderTarget = target;
  assertEquals(mips.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  assertEquals(generated, 1);

  const present = new TriStepPresentSwapChain();
  present.Execute(0, 0, context);

  // Carbon's step calls the SWAP CHAIN's Present, which publishes the surface
  // (TriStepPresentSwapChain.cpp:12-15).
  let presented = null;
  const swapChain = { Present: ctx => { presented = ctx; return true; } };
  present.swapChain = swapChain;
  assertEquals(present.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  assertEquals(presented, context);

  // The frame number is the DEVICE's boundary, not the step's: Carbon's stub
  // advances it in Tr2RenderContextAL::Present and nowhere else, and
  // TriDevice::HandleRenderTick is what calls that (TriDeviceStub.cpp:25).
  const before = context.GetRenderContextAL().GetRenderedFrameNumber();
  context.Present();
  assertEquals(context.GetRenderContextAL().GetRenderedFrameNumber(), before + 1);
});

test("TriStepCopyRenderTarget computes Carbon's copy rectangles", () =>
{
  // Carbon TriStepCopyRenderTarget.cpp:13-95: a negative destination origin
  // clamps to zero and trims the copied region; the destination's TEXTURE
  // takes the copy through CopySubresourceRegion.
  const context = stubContext();
  const source = renderTarget(context, 100, 50);
  const destination = renderTarget(context, 128, 128);
  const copies = [];
  const record = (dest, src, srcRegion) =>
  {
    copies.push({ dest: [ dest.box.left, dest.box.top, dest.box.right, dest.box.bottom ], src, srcRegion });
    return ALResult.S_OK;
  };
  destination.GetRenderTarget().CopySubresourceRegion = record;
  const copy = new TriStepCopyRenderTarget();
  copy.Destination = destination;
  copy.Source = source;
  copy.destinationViewport = { x: -10, y: -5 };
  assertEquals(copy.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  assertEquals(JSON.stringify(copies[0].dest), JSON.stringify([ 0, 0, 90, 45 ]));
  assertEquals(copies[0].src, source.GetRenderTarget());

  copy.sourceViewport = { x: 10, y: 20, width: 30, height: 40 };
  copy.destinationViewport = { x: -5, y: -7 };
  assertEquals(copy.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  const region = copies[1].srcRegion.box;
  assertEquals(JSON.stringify([ region.left, region.top, region.right, region.bottom ]), JSON.stringify([ 10, 20, 35, 53 ]));
  assertEquals(JSON.stringify(copies[1].dest), JSON.stringify([ 0, 0, 25, 33 ]));

  copy.sourceViewport.width = 0;
  assertEquals(copy.Execute(0, 0, context), TriRenderJob.StepResult.RS_OK);
  assertEquals(copies.length, 2, "a source viewport with no extent copies nothing");

  // A texture resource destination: its texture takes the copy.
  const texture = new TriTextureRes();
  const textureCopies = [];
  texture.GetTexture = () => ({ CopySubresourceRegion: (dest, src, srcRegion) =>
  {
    textureCopies.push({ dest: dest.box, srcRegion: srcRegion.box });
    return ALResult.E_FAIL;
  } });
  const textureCopy = new TriStepCopyRenderTarget();
  textureCopy.destinationTexture = texture;
  textureCopy.Source = source;
  textureCopy.destinationViewport = { x: -2, y: -3 };
  textureCopy.sourceViewport = { x: 1, y: 2, width: 3, height: 4 };
  // A failed copy is RS_FAILED: the step observes the backend's result.
  assertEquals(textureCopy.Execute(0, 0, context), TriRenderJob.StepResult.RS_FAILED);
  assertEquals(JSON.stringify([ textureCopies[0].dest.left, textureCopies[0].dest.top ]), JSON.stringify([ -2, -3 ]));
  const box = textureCopies[0].srcRegion;
  assertEquals(JSON.stringify([ box.left, box.top, box.right, box.bottom ]), JSON.stringify([ 1, 2, 4, 6 ]));
});

test("Tr2RenderJobs preserves recurring, once, chained, and update scheduling", () =>
{
  const context = stubContext();
  const scheduler = new Tr2RenderJobs();
  const order = [];
  const makeJob = (name, results) =>
  {
    const job = new TriRenderJob();
    let index = 0;
    job.steps.push(step(name, () =>
    {
      order.push(name);
      return results[Math.min(index++, results.length - 1)];
    }));
    return job;
  };
  scheduler.recurring.push(makeJob("recurring", [TriRenderJob.StepResult.RS_OK]));
  scheduler.once.push(
    makeJob("once-done", [TriRenderJob.StepResult.RS_OK]),
    makeJob("once-yield", [TriRenderJob.StepResult.RS_IN_PROGRESS, TriRenderJob.StepResult.RS_OK])
  );
  scheduler.chained.push(
    makeJob("chain-head", [TriRenderJob.StepResult.RS_IN_PROGRESS, TriRenderJob.StepResult.RS_OK]),
    makeJob("chain-tail", [TriRenderJob.StepResult.RS_OK])
  );
  scheduler.updateRecurring.push(makeJob("update", [TriRenderJob.StepResult.RS_OK]));

  scheduler.Run(0, 0, context);
  assertEquals(order.join(","), "recurring,once-done,once-yield,chain-head");
  assertEquals(scheduler.once.length, 1);
  assertEquals(scheduler.chained.length, 2);
  assertEquals(context.GetStackSizeRT(), 0);
  assertEquals(context.GetStackSizeDS(), 0);

  scheduler.Run(0, 0, context);
  assertEquals(order.join(","), "recurring,once-done,once-yield,chain-head,recurring,once-yield,chain-head,chain-tail");
  assertEquals(scheduler.once.length, 0);
  assertEquals(scheduler.chained.length, 0);
  scheduler.RunUpdate(0, 0);
  assertEquals(order.at(-1), "update");
});

test("Tr2RenderJobs ends delegated batch scope when a job throws", () =>
{
  const context = stubContext();
  const events = [];
  context.BeginBatch = () => events.push("begin-batch");
  context.EndBatch = () => events.push("end-batch");
  const job = new TriRenderJob();
  job.steps.push(step("throw", () => { throw new Error("batch-boom"); }));
  const scheduler = new Tr2RenderJobs();
  scheduler.recurring.push(job);
  let error = null;
  try { scheduler.Run(0, 0, context); }
  catch (caught) { error = caught; }
  assertEquals(error?.message, "batch-boom");
  assertEquals(events.join(","), "begin-batch,end-batch");
});

test("render steps require the owned render-context contract", () =>
{
  assert.throws(() => new TriStepClear().Execute(0, 0, {}), /Clear/);
  assert.throws(() => new TriStepSetViewport().Execute(0, 0, {}), /GetEffectStateManager/);
  const callback = new TriStepPythonCB();
  callback.SetCallback(() => { throw new Error("callback failed"); });
  assert.throws(() => callback.Execute(0, 0, null), /AddDiagnostic/);
});

test("maintained render-job sources remain backend-free", async () =>
{
  // Walked rather than listed: a hardcoded list silently stops covering
  // anything added or moved afterwards, which is exactly when a backend import
  // would slip in.
  const root = new URL("../../src/trinity/renderJob/", import.meta.url);
  const files = [];

  async function collect(dir)
  {
    for (const entry of await readdir(dir, { withFileTypes: true }))
    {
      const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
      if (entry.isDirectory()) await collect(child);
      else if (entry.name.endsWith(".js")) files.push(child);
    }
  }

  await collect(root);
  assertEquals(files.length > 40, true, "the walk found the render-job sources");

  for (const file of files)
  {
    const source = await readFile(file, "utf8");
    if (/GPUDevice|WebGLRenderingContext|GPUBuffer|GPUTexture|GPUCommandEncoder|engine-webgpu|engine-webgl/.test(source))
    {
      throw new Error(`${file.pathname} contains a backend API`);
    }
  }
});
