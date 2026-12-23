import { composeStubResMan } from "../support/stubResMan.js";

composeStubResMan();

import test from "node:test";
import assert from "node:assert/strict";

import { EveEffectRoot2, EveSpaceScene, Tr2DebugRenderer } from "../../npm/dist/trinity/index.js";
import { Tr2GpuResourcePool, Tr2QuadRenderer, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../npm/dist/trinity/core/index.js";
import { PixelFormat, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { TriBatchType } from "../../npm/dist/global/consts/graphics/index.js";
import { withMethods } from "../support/withMethods.js";

/** A context with the stub backend. */
function stubContext()
{
  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 256, height: 256 } });
  const context = new Tr2RenderContext();
  context.SetRenderContextAL(al);
  // The pool creates on the main-thread context, as Carbon's does (Tr2GpuResourcePool.cpp:127).
  Tr2RenderContext_GetMainThreadRenderContext().SetRenderContextAL(al);
  return context;
}

test("Render3DUI gathers only the uiObjects and draws them opaque, then transparent, then debug, as Carbon (EveSpaceScene.cpp:2874-2926)", t =>
{
  const calls = [];
  const scene = new EveSpaceScene();
  const ui = new EveEffectRoot2();
  const world = new EveEffectRoot2();
  const renderable = {};

  withMethods(t, ui, {
    UpdateVisibility(context) { calls.push([ "UpdateVisibility", context ]); },
    GetRenderables__Impostors(out, impostors) { calls.push([ "GetRenderables", impostors ]); out.push(renderable); },
    AddQuadsToQuadRenderer() { calls.push([ "AddQuads" ]); }
  });
  withMethods(t, world, {
    UpdateVisibility() { calls.push([ "world" ]); },
    GetRenderables__Impostors() { calls.push([ "world" ]); }
  });
  scene.uiObjects.push(ui);
  scene.objects.push(world);

  const record = name => function () { calls.push([ name, ...arguments ]); };
  withMethods(t, scene, {
    PopulatePerFramePSData: record("PopulatePerFramePSData"),
    PopulatePerFrameVSData: record("PopulatePerFrameVSData"),
    GetAllBatchesFromRenderables: record("GetAllBatchesFromRenderables"),
    PrepareTransparentBatch: record("PrepareTransparentBatch"),
    FinalizeBatches: record("FinalizeBatches"),
    UpdateVariableStore: record("UpdateVariableStore"),
    ApplyPerFrameData: record("ApplyPerFrameData"),
    RenderOpaqueBatches: record("RenderOpaqueBatches"),
    RenderTransparentBatches: record("RenderTransparentBatches"),
    RenderDebugInfo: record("RenderDebugInfo"),
    ClearBatches: record("ClearBatches")
  });
  const quads = Tr2QuadRenderer.Instance();
  withMethods(t, quads, {
    BeginRendering() { calls.push([ "BeginRendering" ]); },
    GetBatches(type, accumulator) { calls.push([ "QuadGetBatches", type, accumulator ]); },
    DoneRendering() { calls.push([ "DoneRendering" ]); }
  });

  // The destination the post process left bound, as in a frame.
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const destination = pool.GetTempTexture__WidthHeight("destination", 64, 32, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM, Tr2GpuUsage.RENDER_TARGET);
  context.GetEffectStateManager().SetRenderTarget(0, destination.Get());
  scene.Render3DUI(context);

  assert.deepEqual(calls.map(([ name ]) => name), [
    "PopulatePerFramePSData", "PopulatePerFrameVSData",
    "UpdateVisibility", "GetRenderables",
    "GetAllBatchesFromRenderables", "PrepareTransparentBatch",
    "AddQuads", "BeginRendering", "QuadGetBatches", "QuadGetBatches",
    "FinalizeBatches", "UpdateVariableStore", "ApplyPerFrameData",
    "RenderOpaqueBatches", "RenderTransparentBatches",
    "DoneRendering", "RenderDebugInfo", "ClearBatches"
  ], "the scene's own objects are not gathered");

  const batches = scene._secondaryBatches;
  assert.equal(calls[2][1], scene.updateContext, "visibility against the scene's update context");
  assert.equal(calls[3][1], null, "no impostor manager");
  assert.deepEqual(calls[4].slice(1, 5), [ [ renderable ], [], false, batches ], "the secondary batches, without distortion");
  assert.deepEqual(calls.filter(([ name ]) => name === "QuadGetBatches").map(([ , type, accumulator ]) => [ type, accumulator ]), [
    [ TriBatchType.TRIBATCHTYPE_OPAQUE, batches.get(TriBatchType.TRIBATCHTYPE_OPAQUE) ],
    [ TriBatchType.TRIBATCHTYPE_ADDITIVE, batches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE) ]
  ]);
});

test("RenderDebugInfo draws the debug-renderable objects under the reversed-depth projection and restores it (EveSpaceScene.cpp:4007-4048)", t =>
{
  const calls = [];
  const scene = new EveSpaceScene();
  const object = new EveEffectRoot2();
  const debugRenderer = new Tr2DebugRenderer();
  const raw = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1.0001, -1, 0, 0, -0.10001, 0);

  Tr2Renderer.SetProjectionTransform(raw);
  const reversed = Tr2Renderer.GetReversedDepthProjectionTransform(new Float32Array(16));

  withMethods(t, debugRenderer, {
    BeginRender() { calls.push("BeginRender"); },
    EndRender() { calls.push("EndRender"); }
  });
  withMethods(t, object, {
    RenderDebugInfo(renderer)
    {
      assert.equal(renderer, debugRenderer);
      assert.deepEqual(Array.from(Tr2Renderer.GetProjectionTransform()), Array.from(reversed), "reversed depth while drawing");
      calls.push("object");
    }
  });
  withMethods(t, scene.cameraAttachmentParent, { RenderDebugInfo() { calls.push("cameraParent"); } });
  withMethods(t, Tr2Renderer, { RenderDebugInfo() { calls.push("Tr2Renderer"); } });
  scene.objects.push(object);
  scene.debugRenderer = debugRenderer;

  scene.RenderDebugInfo(stubContext());

  assert.deepEqual(calls, [ "BeginRender", "object", "cameraParent", "EndRender", "Tr2Renderer" ]);
  assert.deepEqual(Array.from(Tr2Renderer.GetProjectionTransform()), Array.from(raw), "projection restored");

  // Without a debug renderer it draws nothing.
  calls.length = 0;
  scene.debugRenderer = null;
  scene.RenderDebugInfo(stubContext());
  assert.deepEqual(calls, []);
});
