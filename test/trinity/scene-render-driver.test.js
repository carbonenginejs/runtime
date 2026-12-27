import { EveSpaceScene, Tr2RenderNodeEffect, Tr2DeviceResource } from "../../npm/dist/trinity/index.js";
import { composeStubResMan } from "../support/stubResMan.js";

// Texture parameters ask blue.resMan for their texture as Carbon asks BeResMan,
// which always answers with the typed resource; the stub does the same. Import
// declarations are hoisted, so this runs after every import in the file.
composeStubResMan();

import { TriRenderBatchAccumulator } from "../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
// The frame driver. Carbon's EveSpaceScene::Render is an empty function body and
// TriStepRenderScene calls it anyway, so that path draws nothing in Carbon
// either; EveSpaceSceneRenderDriver is the class that actually drives a frame.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  EveSpaceSceneRenderDriver,
  GpuResourceHandle,
  Tr2ShLightingManager,
  Tr2PostProcess2,
  Tr2PPDepthOfFieldEffect,
  Tr2RenderContext,
  Tr2SSAO,
  Tr2VariableStore,
  Tr2VolumetricsRenderer,
  TriProjection,
  TriView, TriRenderJob, Tr2StepExecuteRenderNode, Tr2RenderTarget, Tr2Renderer,
  TriDevice, Tr2ProfileTimer, trinity
} from "../../npm/dist/trinity/index.js";
import { RenderingMode, TriBatchType, TriStorageFlags } from "../../npm/dist/global/consts/graphics/index.js";
import { CjsDofLayerPass, PixelFormat, TextureType, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { MainStubContext, StubContext, StubTarget } from "../support/stubContext.js";
import { CcpStatistics } from "../../npm/dist/global/statistics/CcpStatistics.js";
import { withMethods } from "../support/withMethods.js";
import { meta } from "../../npm/dist/blue/exposure/index.js";
import { ITr2Scene } from "../../npm/dist/trinity/core/ITr2Scene.js";

// The root timer a render-job step hands the driver (Tr2StepExecuteRenderNode.cpp:49); it captures nothing.
const rootTimer = new Tr2ProfileTimer();

// The driver's pool creates on the main-thread context, as Carbon's does (Tr2GpuResourcePool.cpp:127), so that context
// needs a device whatever context a frame is drawn on.
MainStubContext();

/**
 * A stub-backed context whose backend calls are recorded in order.
 *
 * These assertions used to read the intent queue. The queue is gone, so they
 * read what the backend was actually asked to do - the same claims, one layer
 * closer to the truth.
 */
function recordingContext()
{
  const context = StubContext();
  const al = context.GetRenderContextAL();
  const calls = [];
  const clear = al.Clear.bind(al);

  al.Clear = (options) => { calls.push({ type: "clear" }); return clear(options); };

  // The walk is Trinity's (Carbon declares RenderBatches on Tr2RenderContext,
  // not on the AL), so the submission is recorded where it happens: the
  // context's own walk, which these stand-in accumulators need not satisfy.
  context.RenderBatchesInOrder = (batches) =>
  {
    calls.push({ type: "render-batches", batches });
    return 0;
  };

  return { context, calls };
}

const OPAQUE = TriBatchType.TRIBATCHTYPE_OPAQUE;
const DECAL = TriBatchType.TRIBATCHTYPE_DECAL;

/** A real volumetrics renderer whose fog environment-map update is recorded, then runs. */
function volumetricsRecording(calls)
{
  const renderer = new Tr2VolumetricsRenderer();
  const update = renderer.UpdateFogEnvironmentMap;
  renderer.UpdateFogEnvironmentMap = function (renderContext)
  {
    calls.push([ "UpdateFogEnvironmentMap" ]);
    return update.call(this, renderContext);
  };
  return renderer;
}

/**
 * Records the order the driver calls the scene's CPU steps in: a real EveSpaceScene whose steps the driver calls
 * are replaced by recorders on the instance, as are its own instanced mesh manager's (h:708; GatherBatches
 * cpp:1525-1529). Every replaced method is one EveSpaceScene has.
 */
function sceneRecording(calls)
{
  const scene = new EveSpaceScene();
  Object.assign(scene.instancedMeshManager, {
    CollectMeshes() { calls.push([ "CollectMeshes" ]); },
    GetBatches(frustum, invLodFactor, batches) { calls.push([ "GetBatches", frustum, invLodFactor, batches ]); return 0; },
    ReportUsedScreenSizes() { calls.push([ "ReportUsedScreenSizes" ]); }
  });
  // EveSpaceScene's m_updateContext; the frame's lod factor.
  scene.updateContext.invLodFactor = 0.5;
  return Object.assign(scene, {
    volumetricsRenderer: volumetricsRecording(calls),
    calls,
    // m_display defaults true in Carbon (EveSpaceScene.cpp:177).
    display: true,
    Update(realTime, simTime) { calls.push([ "Update", realTime, simTime ]); },
    BlendLightingOverrides() { calls.push([ "BlendLightingOverrides" ]); },
    UpdateFogSettings() { calls.push([ "UpdateFogSettings" ]); },
    UpdateVisibility() { calls.push([ "UpdateVisibility" ]); },
    GetRenderables(out) { calls.push([ "GetRenderables" ]); return out; },
    PopulateAndApplyPerFrameData() {},
    RenderVolumetrics(_depth, pool) { return [new GpuResourceHandle(), new GpuResourceHandle()]; },
    GetPerFramePSData() { return null; },
    PopulatePerFramePSData() { calls.push([ "PopulatePerFramePSData" ]); },
    GetPerFrameVSData() { return null; },
    PopulatePerFrameVSData() { calls.push([ "PopulatePerFrameVSData" ]); },
    ApplyPerFrameData() { calls.push([ "ApplyPerFrameData" ]); },
    // The scene-side tail of BeginRender (EveSpaceScene.cpp:1427-1436).
    BeginRender(_enableDistortion, renderContext) { this.PopulatePerFramePSData(this.GetPerFramePSData(), renderContext); this.PopulatePerFrameVSData(this.GetPerFrameVSData(), renderContext); this.ApplyPerFrameData(renderContext); },
    // The reflection probe pass, right after BeginRender (driver cpp:491-494); no probe in these frames.
    RenderReflectionPass() { calls.push([ "RenderReflectionPass" ]); },
    RenderBackgroundPass() { calls.push([ "RenderBackgroundPass" ]); return false; },
    // The view's camera (EveSpaceScene.cpp:494-512) and EndRender's last-frame store (cpp:2849-2853), with the
    // matrices the driver hands in and out around them.
    SetCamera(camera) { calls.push([ "SetCamera", camera ]); },
    EndRender() { calls.push([ "EndRender" ]); },
    Render3DUI() { calls.push([ "Render3DUI" ]); },
    RunLensflareOcclusionQueries() { calls.push([ "RunLensflareOcclusionQueries" ]); },
    RenderDepthPass(depthMap, normalMap, customStencil, renderContext, techniqueName) { calls.push([ "RenderDepthPass", normalMap, techniqueName, customStencil ]); },
    RenderShadows() { calls.push([ "RenderShadows" ]); return null; },
    // Distortion is on by default (EveSpaceSceneRenderDriver.h:68); these frames have no distortion batches.
    RenderDistortionBatches() { return false; },
    UpdateVariableStore() { calls.push([ "UpdateVariableStore" ]); },
    // EveSpaceScene.h:522-525; no GPU particle system in these frames.
    GetGpuParticleSystem() { return null; },
    viewLast: new Float32Array(16),
    projectionLast: new Float32Array(16),
    jitteredProjection: Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1),
    postprocess: null,
    // No post-process effects: the chain runs copy, sharpening and tonemapping.
    GetPostProcess() { return null; }
  });
}

/** A batch manager whose map hands back a distinct accumulator per type. */
function batchManager(calls)
{
  // Real enough for Trinity's own walk to run over them and draw nothing.
  const accumulators = new Map([
    [ OPAQUE, { id: "opaque", IsChainedByEffect: () => false, GetBatches: () => [], GetGdprBatches: () => [] } ],
    [ DECAL, { id: "decal", IsChainedByEffect: () => false, GetBatches: () => [], GetGdprBatches: () => [] } ],
    [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, { id: "transparent", IsChainedByEffect: () => false, GetBatches: () => [] } ],
    [ TriBatchType.TRIBATCHTYPE_ADDITIVE, { id: "additive", IsChainedByEffect: () => false, GetBatches: () => [] } ]
  ]);

  return {
    Collect(renderables, reason, renderContext)
    {
      calls.push([ "Collect", renderables, renderContext ]);
    },
    GetBatchMap()
    {
      return {
        accumulators,
        GetAccumulator: type => accumulators.get(type) ?? null,
        // GatherBatches finalizes after the instanced mesh manager commits (cpp:1531).
        Finalize() { calls.push([ "Finalize" ]); }
      };
    }
  };
}

function driverOver(calls, { enableRendering = true } = {})
{
  const driver = new EveSpaceSceneRenderDriver();

  driver.scene = sceneRecording(calls);
  // Carbon's holders (SetCameraToRenderer, cpp:384-391), not stand-ins: the
  // driver reads their transforms.
  driver.view = new TriView();
  driver.projection = new TriProjection();
  driver.enableRendering = enableRendering;
  driver.SetBatchManager(batchManager(calls));

  return driver;
}

test("a driver with no scene, or no camera and no view, does not draw", () =>
{
  // Carbon returns rather than failing: a driver with nothing to draw is a
  // legitimate frame (EveSpaceSceneRenderDriver.cpp:406-425).
  const driver = new EveSpaceSceneRenderDriver();

  assert.equal(driver.Validate(), false);

  driver.scene = sceneRecording([]);
  assert.equal(driver.Validate(), false, "a scene alone is not enough");

  driver.view = {};
  driver.projection = {};
  assert.equal(driver.Validate([{ width: 64, height: 64 }]), true);
});

test("the frame runs Carbon's order", () =>
{
  const calls = [];
  const driver = driverOver(calls);

  driver.Execute([ StubTarget() ], null, 1, 2, rootTimer, StubContext());

  assert.deepEqual(calls.map(([ name ]) => name), [
    // UpdateSceneFrame: the main camera, then the update (EveSpaceSceneRenderDriver.cpp:374-382).
    "SetCamera",
    "Update",
    "BlendLightingOverrides",
    // The volumetrics block (cpp:1374-1379): fog settings, variable store, then the fog environment map.
    "UpdateFogSettings",
    "UpdateVariableStore",
    "UpdateFogEnvironmentMap",
    "UpdateVisibility",
    "GetRenderables",
    "Collect",
    // GatherBatches: the instanced mesh manager after the renderables
    // (cpp:1525-1529), then FinalizeBatches (cpp:1531).
    "CollectMeshes",
    "GetBatches",
    "ReportUsedScreenSizes",
    "Finalize",
    // After the gather: the scene's global textures (cpp:1390-1397).
    "UpdateVariableStore",
    // AFTER the gather: the blended sun colour is only current once lights have
    // been gathered (EveSpaceScene.cpp:1396-1426).
    "PopulatePerFramePSData",
    "PopulatePerFrameVSData",
    // EveSpaceScene::ApplyPerFrameData (cpp:818-828): the scene binds its own
    // blocks, the vertex one for compute too.
    "ApplyPerFrameData",
    // The reflection pass, right after BeginRender (driver cpp:491-494).
    "RenderReflectionPass",
    // The background pass (driver cpp:502-511): the nebula, before the depth pass.
    "RenderBackgroundPass",
    // The depth pass (driver cpp:514-521), before SSAO and the main pass.
    "RenderDepthPass",
    // The shadows, after the depth pass and before SSAO (driver cpp:529-532).
    "RenderShadows",
    // After the main pass, on the scene target with read-only depth: lens-flare
    // occlusion and the occlusion buffer's compute (driver cpp:587-592).
    "RunLensflareOcclusionQueries",
    // Then the last-frame store (cpp:2866-2868, driver :597-598).
    "EndRender",
    // After the post process: the camera onto the renderer again, then the 3D UI (driver cpp:599-603). The
    // frustum is not stamped again: the 3D UI's objects keep the one BeginRender derived.
    "Render3DUI"
  ]);
});

test("each section is timed under the root timer's name and capture flags (cpp:74-116, :480-628 at trinity 2387352d)", t =>
{
  const sections = [ [ "update", "Update" ], [ "beginRender", "BeginRender" ], [ "reflections", "RenderReflections" ],
    [ "background", "BackgroundPass" ], [ "depthPass", "DepthPass" ], [ "shadows", "Shadows" ], [ "ssao", "SSAO" ],
    [ "mainPass", "MainPass" ], [ "endRender", "EndRender" ], [ "postProcess", "PostProcess" ], [ "ui3d", "Render3dUI" ] ];
  // Each section's first end makes its <name>/cpuTime entry (Tr2ProfileTimer.cpp:74-80).
  t.after(() =>
  {
    for (const entry of CcpStatistics.GetEntryArray().filter(entry => entry.GetName().startsWith("DriverSections/")))
      CcpStatistics.Unregister(entry);
  });

  const root = new Tr2ProfileTimer();
  root.SetStatName("DriverSections");
  root.SetCaptureCpuTime(true);
  const driver = driverOver([]);
  driver.Execute([ StubTarget() ], null, 1, 2, root, StubContext());

  for (const [ member, name ] of sections)
  {
    const timer = driver._timers[member];
    assert.equal(timer.GetStatName(), "DriverSections/" + name, member);
    assert.equal(timer.GetCaptureCpuTime(), true, member);
    assert.equal(timer.GetCaptureGpuTime(), false, member);
    assert.ok(timer.CpuTime() >= 0, member + " ended");
  }

  // A root that captures nothing turns each section's capture off (cpp:89-90).
  root.SetCaptureCpuTime(false);
  driver.Execute([ StubTarget() ], null, 1, 2, root, StubContext());
  for (const [ member ] of sections) assert.equal(driver._timers[member].GetCaptureCpuTime(), false, member);
});

test("the instanced mesh manager draws into the primary accumulators (EveSpaceScene.cpp:1527)", () =>
{
  const calls = [];
  const driver = driverOver(calls);

  driver.Execute([ StubTarget() ], null, 1, 2, rootTimer, StubContext());

  const [ , frustum, invLodFactor, batches ] = calls.find(([ name ]) => name === "GetBatches");
  assert.equal(frustum, driver.scene.updateContext.frustum, "the update context's frustum");
  assert.equal(invLodFactor, 0.5, "the update context's inverse LOD factor");
  // Carbon pairs OPAQUE, DECAL, ADDITIVE, DEPTH and DISTORTION; this map
  // collects the drawn families, so the first three are paired.
  assert.deepEqual(batches.map(([ type, accumulator ]) => [ type, accumulator.id ]),
    [ [ OPAQUE, "opaque" ], [ DECAL, "decal" ], [ TriBatchType.TRIBATCHTYPE_ADDITIVE, "additive" ] ]);
});

test("a GPU particle system updates after the scene and renders in the main pass", () =>
{
  // UpdateGpuParticleSystem (EveSpaceSceneRenderDriver.cpp:634-642), called
  // after the scene update (:479-481); the render after the transparent and
  // distortion batches (EveSpaceScene.cpp:2766-2771). The order test above,
  // with no system, is the negative control: neither call appears there.
  const calls = [];
  const driver = driverOver(calls);
  const ps = {
    Update(time, originShift) { calls.push([ "ParticlesUpdate", time, originShift ]); },
    Render() { calls.push([ "ParticlesRender" ]); }
  };
  driver.scene.GetGpuParticleSystem = () => ps;
  driver.scene.PopulateAndApplyPerFrameData = () => calls.push([ "PopulateAndApplyPerFrameData" ]);
  driver.scene.updateTime = 20_000_000;
  driver.scene.updateContext.GetOriginShift = () => "shift";

  driver.Execute([ StubTarget() ], null, 1, 2, rootTimer, StubContext());

  const names = calls.map(([ name ]) => name);
  const update = names.indexOf("Update");
  assert.deepEqual(names.slice(update, update + 3), [ "Update", "PopulateAndApplyPerFrameData", "ParticlesUpdate" ]);
  assert.deepEqual(calls[update + 2], [ "ParticlesUpdate", 20_000_000, "shift" ], "the scene's Be::Time ticks pass through (cpp:640); origin shift is unchanged");
  assert.equal(names.filter(name => name === "ParticlesRender").length, 1);
  assert.ok(names.indexOf("ParticlesRender") < names.indexOf("EndRender"), "within the frame, before EndRender");
});

test("the camera reaches the renderer before the scene updates", () =>
{
  // Carbon's order (cpp:476 -> 479), so the scene's own update reads this
  // frame's view rather than the previous one's.
  const calls = [];

  driverOver(calls).Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());

  assert.ok(
    calls.findIndex(([ name ]) => name === "SetCamera")
      < calls.findIndex(([ name ]) => name === "Update")
  );
});

test("opaque, decal, transparent and additive are submitted, in that order (EveSpaceScene.cpp:2676, :2722)", () =>
{
  const { context, calls } = recordingContext();

  driverOver([]).Execute([ StubTarget() ], null, 0, 0, rootTimer, context);

  const submissions = calls.filter(call => call.type === "render-batches");

  assert.deepEqual(submissions.map(call => call.batches.id), [ "opaque", "decal", "transparent", "additive" ]);
});

test("transparent then additive follow the opaque family, under RM_ALPHA and RM_ALPHA_ADDITIVE, all with the depth read-only (EveSpaceScene.cpp:1156-1178, :2658, :2737)", () =>
{
  const { context, calls } = recordingContext();
  const driver = driverOver([]);
  const accumulators = new Map([
    [ OPAQUE, { id: "opaque", IsChainedByEffect: () => false, GetBatches: () => [], GetGdprBatches: () => [] } ],
    [ DECAL, { id: "decal", IsChainedByEffect: () => false, GetBatches: () => [], GetGdprBatches: () => [] } ],
    [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, { id: "transparent", IsChainedByEffect: () => false, GetBatches: () => [] } ],
    [ TriBatchType.TRIBATCHTYPE_ADDITIVE, { id: "additive", IsChainedByEffect: () => false, GetBatches: () => [] } ]
  ]);
  driver.SetBatchManager({ Collect() {}, GetBatchMap: () => ({ accumulators, GetAccumulator: type => accumulators.get(type) ?? null, Finalize() {} }) });

  const esm = context.GetEffectStateManager();
  const apply = esm.ApplyStandardStates.bind(esm);
  esm.ApplyStandardStates = mode => { calls.push({ type: "states", mode }); return apply(mode); };
  const readOnly = context.SetReadOnlyDepth.bind(context);
  context.SetReadOnlyDepth = enable => { calls.push({ type: "readOnly", enable }); return readOnly(enable); };

  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, context);

  const trace = calls.map(call =>
    call.type === "render-batches" ? call.batches.id
      : call.type === "states" ? `states:${call.mode}`
        : call.type === "readOnly" ? `readOnly:${call.enable}` : null).filter(Boolean);
  const start = trace.lastIndexOf("readOnly:true", trace.indexOf("opaque"));

  assert.deepEqual(trace.slice(start, start + 11), [
    "readOnly:true",
    `states:${RenderingMode.RM_OPAQUE}`,
    "opaque",
    `states:${RenderingMode.RM_DECAL}`,
    "decal",
    // The opaque colour copy after the opaque family (EveSpaceScene.cpp:2686-2697).
    `states:${RenderingMode.RM_FULLSCREEN}`,
    `states:${RenderingMode.RM_ALPHA}`,
    "transparent",
    `states:${RenderingMode.RM_ALPHA_ADDITIVE}`,
    "additive",
    "readOnly:false"
  ]);
});

test("the main pass draws through the driver's visualize method, and the scene has its own back before the post process (EveSpaceSceneRenderDriver.cpp:558-560; EveSpaceScene.cpp:1198-1249)", t =>
{
  const { context, calls } = recordingContext();
  const driver = driverOver([]);
  const target = StubTarget();
  const { VM_NONE, VM_WHITE } = EveSpaceSceneRenderDriver.EveVisualizeMethod;
  const families = [ "opaque", "decal", "transparent", "additive" ];
  const overrides = [];
  let duringPostProcess = null;

  context.RenderBatchesWithOverride = batches => { overrides.push(batches.id); return 0; };
  const execute = driver.postProcess.Execute.bind(driver.postProcess);
  driver.postProcess.Execute = (...args) => { duringPostProcess = driver.scene.visualizeMethod; return execute(...args); };
  t.after(() =>
  {
    driver.Destruct();
    target.Destroy();
    context.Destruct();
  });
  driver.scene.visualizeMethod = VM_NONE;
  driver.visualizeMethod = VM_WHITE;

  driver.Execute([ target ], null, 0, 0, rootTimer, context);

  assert.deepEqual(overrides, families, "every family through the visualizer's effect");
  assert.equal(calls.filter(call => call.type === "render-batches" && families.includes(call.batches.id)).length, 0, "none with its own materials");
  assert.equal(duringPostProcess, VM_NONE);
  assert.equal(driver.scene.visualizeMethod, VM_NONE);
});

test("the subsurface scattering takes the opaque then the decal batches, with the depth read-only, as Carbon's whole colour pass holds it (EveSpaceScene.cpp:2658, :2699-2702, :2737)", t =>
{
  const context = StubContext();
  const driver = driverOver([]);
  const target = StubTarget();
  const state = { readOnly: false };
  const runs = [];
  // A body in the opaque list and a head in the decal list; neither effect has an SSSSS technique here, so the
  // frame takes no opaque copy and the stand-ins are never drawn.
  const shader = { GetTechniqueIndex: () => -1 };
  const opaque = { IsChainedByEffect: () => false, GetBatches: () => [ { id: "body", shader } ], GetGdprBatches: () => [] };
  const decal = { IsChainedByEffect: () => false, GetBatches: () => [ { id: "head", shader } ], GetGdprBatches: () => [] };
  const lists = new Map([ [ OPAQUE, opaque ], [ TriBatchType.TRIBATCHTYPE_DECAL, decal ], [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, { IsChainedByEffect: () => false, GetBatches: () => [] } ], [ TriBatchType.TRIBATCHTYPE_ADDITIVE, { IsChainedByEffect: () => false, GetBatches: () => [] } ] ]);

  driver.SetBatchManager({ Collect() {}, GetBatchMap: () => ({ accumulators: lists, GetAccumulator: type => lists.get(type) ?? null, Finalize() {} }) });
  context.RenderBatchesInOrder = () => 0;
  t.mock.method(context.GetRenderContextAL(), "SetReadOnlyDepth", enable => { state.readOnly = enable; });
  t.mock.method(driver.scene.subSurfaceScattering, "SetupScreenSpaceSubSurfaceScattering", (_context, batches) =>
  {
    runs.push({ batches: batches.GetBatches().map(batch => batch.id), readOnly: state.readOnly });
  });
  t.after(() =>
  {
    driver.Destruct();
    target.Destroy();
    context.Destruct();
  });

  driver.Execute([ target ], null, 0, 0, rootTimer, context);

  // Departure: the decal list joins the opaque one, so decal-list skin (a character's head) scatters.
  assert.deepEqual(runs, [ { batches: [ "body", "head" ], readOnly: true } ]);
  assert.equal(state.readOnly, false, "writable again after");
  assert.equal(driver._subsurfaceBatches.GetBatches().length, 0, "the scratch list holds nothing after the pass");
});

test("the main view's skin scattering picks the scene Tr2SSSSS, our skin scatter, or the skin scatter without its filter", t =>
{
  const context = StubContext();
  const driver = driverOver([]);
  const target = StubTarget();
  const runs = [];
  const shader = { GetTechniqueIndex: () => -1 };
  const opaque = { IsChainedByEffect: () => false, GetBatches: () => [ { id: "body", shader } ], GetGdprBatches: () => [] };
  const lists = new Map([ [ OPAQUE, opaque ], [ DECAL, { IsChainedByEffect: () => false, GetBatches: () => [], GetGdprBatches: () => [] } ], [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, { IsChainedByEffect: () => false, GetBatches: () => [] } ], [ TriBatchType.TRIBATCHTYPE_ADDITIVE, { IsChainedByEffect: () => false, GetBatches: () => [] } ] ]);
  driver.SetBatchManager({ Collect() {}, GetBatchMap: () => ({ accumulators: lists, GetAccumulator: type => lists.get(type) ?? null, Finalize() {} }) });
  context.RenderBatchesInOrder = () => 0;
  t.mock.method(driver.scene.subSurfaceScattering, "SetupScreenSpaceSubSurfaceScattering", () => runs.push("Tr2SSSSS"));
  t.mock.method(driver.skinScatter, "SetupScreenSpaceSubSurfaceScattering", (_context, batches) =>
  {
    runs.push([ driver.skinScatter.filter ? "skin scatter" : "none", Array.from(driver.skinScatter.subSurfaceFrontScatterColor), batches.GetBatches().map(batch => batch.id) ]);
  });
  t.after(() =>
  {
    driver.Destruct();
    target.Destroy();
    context.Destruct();
  });
  driver.scene.subSurfaceScattering.subSurfaceFrontScatterColor.set([ 0.5, 0.25, 0.125, 1 ]);

  const { NONE, TR2SSSSS, SKIN_SCATTER } = EveSpaceSceneRenderDriver.SubSurfaceScatteringMode;
  assert.equal(driver.subSurfaceScatteringMode, TR2SSSSS, "Carbon's by default");
  for (const mode of [ TR2SSSSS, SKIN_SCATTER, NONE ])
  {
    driver.subSurfaceScatteringMode = mode;
    driver.Execute([ target ], null, 0, 0, rootTimer, context);
  }

  assert.deepEqual(runs, [
    "Tr2SSSSS",
    [ "skin scatter", [ 0.5, 0.25, 0.125, 1 ], [ "body" ] ],
    [ "none", [ 0.5, 0.25, 0.125, 1 ], [ "body" ] ]
  ]);
});

/**
 * One frame with a depth of field, over a transparent and an additive accumulator: each of their submissions with the
 * layer pass, coverage discard and depth access it drew under and the target it drew into; each depth-of-field run
 * with the depth it read; and each composite with the texture it drew.
 */
function depthOfFieldFrame(t, transparentDepth)
{
  const context = StubContext();
  const al = context.GetRenderContextAL();
  const driver = driverOver([]);
  const target = StubTarget();
  const state = { pass: CjsDofLayerPass.NONE, discard: 0, readOnly: false };
  const draws = [], blurs = [], composites = [];
  const bound = () => context.GetRenderTarget(0).TrinityALImpl_GetObject();

  const accumulators = new Map([
    [ OPAQUE, { id: "opaque", IsChainedByEffect: () => false, GetBatches: () => [], GetGdprBatches: () => [] } ],
    [ DECAL, { id: "decal", IsChainedByEffect: () => false, GetBatches: () => [], GetGdprBatches: () => [] } ],
    [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, { id: "transparent", IsChainedByEffect: () => false, GetBatches: () => [], GetBatchCount: () => 1 } ],
    [ TriBatchType.TRIBATCHTYPE_ADDITIVE, { id: "additive", IsChainedByEffect: () => false, GetBatches: () => [], GetBatchCount: () => 1 } ]
  ]);
  driver.SetBatchManager({ Collect() {}, GetBatchMap: () => ({ accumulators, GetAccumulator: type => accumulators.get(type) ?? null, Finalize() {} }) });

  t.mock.method(al, "SetDepthOfFieldLayerPass", pass => { state.pass = pass; });
  t.mock.method(al, "SetCoverageDiscard", mode => { state.discard = mode; });
  t.mock.method(al, "SetReadOnlyDepth", enable => { state.readOnly = enable; });
  t.mock.method(al, "GetReadOnlyDepth", () => state.readOnly);
  context.RenderBatchesInOrder = batches =>
  {
    if (batches.id === "transparent" || batches.id === "additive") draws.push({ id: batches.id, ...state, target: bound() });
    return 0;
  };

  const drawTexture = Tr2Renderer.drawTexture;
  t.mock.method(Tr2Renderer, "drawTexture", (renderContext, texture, ...rest) =>
  {
    if (state.pass !== CjsDofLayerPass.NONE) composites.push({ pass: state.pass, texture: texture.TrinityALImpl_GetObject(), target: bound() });
    return drawTexture.call(Tr2Renderer, renderContext, texture, ...rest);
  });

  const blur = driver.postProcess.RenderDepthOfField;
  driver.postProcess.RenderDepthOfField = function (image, ...rest)
  {
    blurs.push({ image: image.TrinityALImpl_GetObject(), depth: Tr2VariableStore.globalStore().FindVariable("DepthMap").GetValue().GetTexture().TrinityALImpl_GetObject() });
    return blur.call(this, image, ...rest);
  };

  const depthOfField = new Tr2PPDepthOfFieldEffect();
  depthOfField.scale = 4;
  Tr2PPDepthOfFieldEffect.postprocessDofTransparentDepth = transparentDepth;
  const postProcess = new Tr2PostProcess2();
  postProcess.SetDepthOfField(depthOfField);
  driver.scene.GetPostProcess = () => postProcess;

  Tr2PPDepthOfFieldEffect.postprocessDofEnabled = true;
  t.after(() =>
  {
    Tr2PPDepthOfFieldEffect.postprocessDofEnabled = false;
    Tr2PPDepthOfFieldEffect.postprocessDofTransparentDepth = true;
    driver.Destruct();
    target.Destroy();
    context.Destruct();
  });
  driver.Execute([ target ], null, 0, 0, rootTimer, context);
  return { draws, blurs, composites, state };
}

test("with postprocessDofTransparentDepth off the transparent family draws into the scene and depth of field runs once", t =>
{
  const { draws, blurs, composites } = depthOfFieldFrame(t, false);

  assert.deepEqual(draws.map(({ id, pass, discard }) => [ id, pass, discard ]), [ [ "transparent", 0, 0 ], [ "additive", 0, 0 ] ]);
  assert.equal(draws[0].target, draws[1].target, "both in the scene colour");
  assert.equal(blurs.length, 1);
  assert.equal(composites.length, 0);
});

test("with postprocessDofTransparentDepth on the transparent and additive batches draw as layers, each blurred by its own depth and composited", t =>
{
  const { LAYER_MASK, COVERAGE_DEPTH, COMPOSITE_MULTIPLY, COMPOSITE_ADD, NONE } = CjsDofLayerPass;
  const { draws, blurs, composites, state } = depthOfFieldFrame(t, true);

  // Colour with the depth read-only, the transparent layer's transmittance mask, then the coverage depth, which writes it.
  assert.deepEqual(draws.map(({ id, pass, discard, readOnly }) => [ id, pass, discard, readOnly ]), [
    [ "transparent", NONE, 0, true ],
    [ "transparent", LAYER_MASK, 0, true ],
    [ "transparent", COVERAGE_DEPTH, 1, false ],
    [ "additive", NONE, 0, true ],
    [ "additive", COVERAGE_DEPTH, 2, false ]
  ]);

  // The scene first, then each layer's image and the mask, a layer's two by the same depth and no two layers by one.
  const transparent = draws[0].target, mask = draws[1].target, additive = draws[3].target, scene = blurs[0].image;
  assert.equal(new Set([ scene, transparent, mask, additive ]).size, 4, "the layers are not the scene colour, nor each other");
  assert.deepEqual(blurs.slice(1).map(({ image }) => [ transparent, mask, additive ].indexOf(image)), [ 0, 1, 2 ]);
  assert.equal(blurs[1].depth, blurs[2].depth);
  assert.equal(new Set([ blurs[0].depth, blurs[1].depth, blurs[3].depth ]).size, 3);

  // Onto the scene: times the transmittance, plus the transparent colour, plus the additive colour.
  assert.deepEqual(composites.map(({ pass, texture }) => [ pass, [ transparent, mask, additive ].indexOf(texture) ]),
    [ [ COMPOSITE_MULTIPLY, 1 ], [ COMPOSITE_ADD, 0 ], [ COMPOSITE_ADD, 2 ] ]);
  assert.equal(composites.every(({ target }) => target === scene), true);

  assert.deepEqual(state, { pass: NONE, discard: 0, readOnly: false }, "nothing is left set");
});

test("the target and a clear are recorded before anything is submitted", () =>
{
  const { context, calls } = recordingContext();
  const target = StubTarget();

  driverOver([]).Execute([ target ], null, 0, 0, rootTimer, context);

  const types = calls.map(call => call.type);

  assert.ok(types.indexOf("clear") < types.indexOf("render-batches"));
});

test("rendering disabled still updates the scene", () =>
{
  // Not a no-op in Carbon either (cpp:408-419): simulation keeps running while
  // nothing is drawn, so a paused view does not freeze the world.
  const calls = [];
  const { context, calls: backend } = recordingContext();

  driverOver(calls, { enableRendering: false }).Execute(null, null, 0, 0, rootTimer, context);

  assert.ok(calls.some(([ name ]) => name === "Update"), "the scene still updated");
  assert.equal(calls.some(([ name ]) => name === "Collect"), false, "but nothing gathered");
  assert.equal(backend.filter(call => call.type === "render-batches").length, 0);
});

test("the constructor loads the reflection correction lookup, and each frame registers it, or black while off (cpp:159-163, :518)", () =>
{
  const driver = driverOver([]);
  const { context } = recordingContext();
  const lookupTable = () => Tr2VariableStore.globalStore().FindVariable("EveSpaceSceneReflectionCorrectionLookupTable").GetValue();

  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, context);
  assert.equal(lookupTable().GetPath(), "res:/texture/reflectioncorrection/128x128.dds");

  driver.reflectionCorrectionEnabled = false;
  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, context);
  assert.equal(lookupTable().GetPath(), "res:/texture/global/black.dds");
});

test("the collect sees the render context it will be submitted through", () =>
{
  const calls = [];
  const context = StubContext();

  driverOver(calls).Execute([ StubTarget() ], null, 0, 0, rootTimer, context);

  const [ , , passed ] = calls.find(([ name ]) => name === "Collect");

  assert.equal(passed, context);
});

test("with a destination, the scene renders off-screen and the post process draws it in", () =>
{
  // Carbon renders into customBackBuffer and depthBuffer (cpp:461, 471), then
  // binds the destination and runs the post process into it (cpp:602-609).
  const context = StubContext();
  const target = StubTarget();
  const driver = driverOver([]);
  const before = context.GetRenderTarget(0).TrinityALImpl_GetObject();

  driver.Execute([ target ], null, 0, 0, rootTimer, context);

  const tonemapping = driver.postProcess.tonemappingEffect;
  assert.equal(tonemapping.GetOption("TONE_MAPPING_METHOD"), "TONE_MAPPING_DISABLED", "the tonemapper ran");

  // Carbon pushes RT0, RT1 and the depth stencil for the frame and pops them
  // on every exit (cpp:450-457): the caller's binding comes back, not the
  // destination the post process drew into.
  assert.equal(context.GetRenderTarget(0).TrinityALImpl_GetObject(), before, "the caller's target is restored when the frame ends");
});

test("the frame is reverse-Z: depth clears to 0 under an inverted depth test, restored after", () =>
{
  const driver = driverOver([]);
  const context = StubContext();
  const al = context.GetRenderContextAL();
  const esm = context.GetEffectStateManager();
  const clears = [];
  const clear = al.Clear.bind(al);

  al.Clear = options =>
  {
    clears.push({ depth: options?.depth, inverted: esm.IsDepthTestInverted() });
    return clear(options);
  };

  driver.Execute([ StubTarget() ], null, 1, 2, rootTimer, context);

  // Carbon: SetInvertedDepthTest( true ) for the frame (cpp:446-447) and the
  // scene target cleared to depth 0 (cpp:474).
  assert.deepEqual(clears[0], { depth: 0, inverted: true });
  assert.equal(esm.IsDepthTestInverted(), false, "restored on exit");
});

test("rendering disabled updates the scene and borrows, binds and clears nothing", () =>
{
  const calls = [];
  const driver = driverOver(calls, { enableRendering: false });
  const context = StubContext();
  const al = context.GetRenderContextAL();
  let cleared = 0;
  const clear = al.Clear.bind(al);

  al.Clear = options => { cleared++; return clear(options); };

  driver.Execute([ StubTarget() ], null, 1, 2, rootTimer, context);

  // Carbon's disabled branch (cpp:500-510): the main camera applied, the scene updated.
  assert.deepEqual(calls.map(([ name ]) => name), [ "SetCamera", "Update" ]);
  assert.equal(cleared, 0);
});

/** Runs one off-screen frame at an anti-aliasing quality, recording what the post process received. */
function taaFrame(antiAliasingQuality)
{
  const calls = [];
  const driver = driverOver(calls);
  const received = [];

  driver.scene.postprocess = new Tr2PostProcess2();
  driver.antiAliasingQuality = antiAliasingQuality;

  const execute = driver.postProcess.Execute.bind(driver.postProcess);

  driver.postProcess.Execute = (...args) =>
  {
    received.push({ velocity: args[3]?.Get() ?? null, opaque: args[4]?.Get() ?? null });
    return execute(...args);
  };

  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());

  return { driver, received };
}

test("ambient occlusion: the depth pass gets a normal map, and the SSAO filters it", () =>
{
  const calls = [];
  const driver = driverOver(calls);
  const filtered = [];

  driver.scene.display = true;
  driver.SSAO = new Tr2SSAO();
  // The filter's own work is Tr2SSAO's; here, only what the driver hands it.
  // An invalid answer is Carbon's failed filter: the empty SSAO goes in.
  driver.SSAO.Filter = (depth, normal, pool, renderContext, temporal) =>
  {
    filtered.push({ normal, temporal, enabled: driver.SSAO.enabled, quality: driver.SSAO.quality });
    return { IsValid: () => false };
  };

  // High (cpp:257-280): enabled at HIGHEST, full resolution, and a normal map
  // for the depth pass (GetNormalMapIfNeeded, cpp:672-685).
  driver.aoQuality = EveSpaceSceneRenderDriver.AmbientOcclusionQuality.High;
  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());

  const [ , normalMap, techniqueName ] = calls.find(([ name ]) => name === "RenderDepthPass");

  assert.notEqual(normalMap, null);
  assert.equal(techniqueName, "Depth");
  assert.deepEqual(filtered, [ { normal: normalMap, temporal: false, enabled: true, quality: Tr2SSAO.SSAOQuality.HIGHEST } ]);

  // Low: LOW, downsampled.
  driver.aoQuality = EveSpaceSceneRenderDriver.AmbientOcclusionQuality.Low;
  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
  assert.equal(driver.SSAO.quality, Tr2SSAO.SSAOQuality.LOW);
  assert.equal(driver.SSAO.downsampled, true);

  // Disabled: the SSAO is switched off and the depth pass draws depth only.
  calls.length = 0;
  driver.aoQuality = EveSpaceSceneRenderDriver.AmbientOcclusionQuality.Disabled;
  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
  assert.equal(driver.SSAO.enabled, false);
  assert.equal(calls.find(([ name ]) => name === "RenderDepthPass")[1], null);
});

test("PropagateSettings puts TAA on the scene's default post process at the setting's quality", () =>
{
  // cpp:212-231: created when absent, its quality the AntiAliasingQuality value.
  const { driver } = taaFrame(3);
  const taa = driver.scene.postprocess.GetTaaIfAvailable();

  assert.notEqual(taa, null);
  assert.equal(taa.quality, 3);

  // Disabled removes it.
  driver.antiAliasingQuality = 0;
  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
  assert.equal(driver.scene.postprocess.GetTaaIfAvailable(), null);
});

test("anti-aliasing borrows the velocity map, and from Medium the opaque copy, for the post process", () =>
{
  // Off: neither (GetVelocityMapIfNeeded cpp:653-668, GetOpaqueColorMapIfNeeded cpp:702-719).
  assert.deepEqual(taaFrame(0).received, [ { velocity: null, opaque: null } ]);

  // Low: velocity only, R16G16_FLOAT.
  const [ low ] = taaFrame(1).received;
  assert.notEqual(low.velocity, null);
  assert.equal(low.opaque, null);

  // Medium and above: both.
  const [ high ] = taaFrame(3).received;
  assert.notEqual(high.velocity, null);
  assert.notEqual(high.opaque, null);
});

test("the last frame's camera is handed to the scene and back, around EndRender", () =>
{
  // cpp:431-432 in, 597-598 out: the driver owns viewLast/projectionLast.
  const calls = [];
  const driver = driverOver(calls);
  const stored = Float32Array.of(2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1);

  driver.scene.EndRender = () => driver.scene.viewLast.set(stored);
  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
  assert.deepEqual(Array.from(driver._viewLast), Array.from(stored), "handed out after EndRender");

  driver.scene.viewLast.fill(0);
  driver.scene.EndRender = () => {};
  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
  assert.deepEqual(Array.from(driver.scene.viewLast), Array.from(stored), "handed in at the next frame");
});

test("GetJitterMatrix is identity without TAA and Carbon's 4-sample pattern with it; SetCamera draws with the jittered projection and EndRender stores the unjittered one (EveSpaceSceneRenderDriver.cpp:623-648, EveSpaceScene.cpp:494-502, :2849-2853)", async () =>
{
  const { EveSpaceScene, EveSceneViewCamera } = await import("../../npm/dist/trinity/index.js");
  const driver = driverOver([]);
  const scene = new EveSpaceScene();
  const context = StubContext();
  const identity = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  const size = { width: 200, height: 100 };

  driver.scene = scene;

  // No TAA: identity (cpp:643-646).
  assert.deepEqual(Array.from(driver.GetJitterMatrix(200, 100, context)), Array.from(identity));

  // TAA on the default post process: sample frame % 4, 2 * sample / size (Tr2PostProcessRenderer.cpp:646-657).
  scene.postprocess = new Tr2PostProcess2();
  scene.postprocess.SetTaa(new (await import("../../npm/dist/trinity/postProcess/index.js")).Tr2PPTaaEffect());
  const jitter = driver.GetJitterMatrix(200, 100, context);
  const sample = [ [ 0.125, -0.375 ], [ -0.125, 0.375 ], [ 0.375, 0.125 ], [ -0.375, -0.125 ] ][context.GetRecordingFrameNumber() % 4];
  const [ jx, jy ] = [ Math.fround(2 * sample[0] / 200), Math.fround(2 * sample[1] / 100) ];

  assert.equal(jitter[12], jx);
  assert.equal(jitter[13], jy);

  // The scene draws with projection * jitter, a clip-space translation after the projection: column-major [12], [13].
  scene.SetCamera(EveSceneViewCamera.create__Camera(identity, identity, size, jitter));
  assert.equal(scene.jitteredProjection[12], jx);
  assert.equal(scene.jitteredProjection[13], jy);
  assert.deepEqual(Array.from(Tr2Renderer.GetProjectionTransform()), Array.from(scene.jitteredProjection));

  // EndRender stores the UNJITTERED projection for next frame. Its per-frame data needs a renderer this test has not
  // got.
  Tr2Renderer.SetViewTransform(identity);
  scene.PopulatePerFramePSData = scene.PopulatePerFrameVSData = scene.ApplyPerFrameData = () => {};
  scene.EndRender(context);
  assert.deepEqual(Array.from(scene.projectionLast), Array.from(identity));
});

test("Tr2PostProcessRenderer.getJitter is Carbon's GetJitter: four samples in turn as a clip-space translation (Tr2PostProcessRenderer.cpp:646-657)", async () =>
{
  const { Tr2PostProcessRenderer } = await import("../../npm/dist/trinity/postProcess/Tr2PostProcessRenderer.js");
  const out = new Float32Array(16);
  const samples = [ [ 0.125, -0.375 ], [ -0.125, 0.375 ], [ 0.375, 0.125 ], [ -0.375, -0.125 ] ];
  for (let frame = 0; frame < 8; frame++)
  {
    assert.equal(Tr2PostProcessRenderer.getJitter(out, frame, 200, 100), out);
    const [ x, y ] = samples[frame % 4];
    assert.deepEqual(Array.from(out), Array.from(Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2 * x / 200, 2 * y / 100, 0, 1)));
  }
});

test("EndRender fills the per-frame data, draws the lens flares additively with depth read-only and ends its span, then stores the last frame (cpp:2789-2853)", async () =>
{
  const { EveSpaceScene } = await import("../../npm/dist/trinity/index.js");
  const scene = new EveSpaceScene();
  const context = StubContext();
  const calls = [];
  const identity = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);

  Tr2Renderer.SetViewTransform(identity);
  context.SetTriPoolAllocator({ Allocate: () => ({}), Clear() {} });

  const readOnly = context.SetReadOnlyDepth.bind(context);
  context.SetReadOnlyDepth = enable => { calls.push(`readOnly:${enable}`); return readOnly(enable); };
  context.RenderBatches = batches => { assert.equal(batches.constructor, TriRenderBatchAccumulator); calls.push("render:TriRenderBatchAccumulator"); return true; };
  const esm = context.GetEffectStateManager();
  const apply = esm.ApplyStandardStates.bind(esm);
  esm.ApplyStandardStates = mode => { calls.push(`states:${mode}`); return apply(mode); };

  const renderable = {
    GetPerObjectData: () => { calls.push("perObject"); return { id: "flare" }; },
    GetBatches: (_batches, batchType) => calls.push(`batches:${batchType}`)
  };
  scene.lensflares.push({ GetRenderables: (_frustum, visible) => { visible.push(renderable); return visible; } });
  scene.PopulatePerFramePSData = () => calls.push("perFramePS");
  scene.PopulatePerFrameVSData = () => calls.push("perFrameVS");
  scene.ApplyPerFrameData = () => calls.push("applyPerFrame");
  const begin = esm.BeginManagedRendering.bind(esm);
  const end = esm.EndManagedRendering.bind(esm);
  esm.BeginManagedRendering = () => { calls.push("begin"); return begin(); };
  esm.EndManagedRendering = () => { calls.push("end"); return end(); };

  scene.EndRender(context);

  assert.deepEqual(calls, [
    // EndView's managed span opens under RM_OPAQUE, with the per-frame data filled and bound again (cpp:2789-2794).
    "begin",
    `states:${RenderingMode.RM_OPAQUE}`,
    "perFramePS",
    "perFrameVS",
    "applyPerFrame",
    "readOnly:true",
    "perObject",
    `batches:${TriBatchType.TRIBATCHTYPE_ADDITIVE}`,
    `states:${RenderingMode.RM_ALPHA_ADDITIVE}`,
    "render:TriRenderBatchAccumulator",
    "readOnly:false",
    // and ends after the lens flares (cpp:2843).
    "end"
  ]);

  // No flare, no draw; the last-frame store still runs.
  calls.length = 0;
  scene.lensflares.length = 0;
  scene.EndRender(context);
  assert.deepEqual(calls, [ "begin", `states:${RenderingMode.RM_OPAQUE}`, "perFramePS", "perFrameVS", "applyPerFrame", "end" ]);
  assert.deepEqual(Array.from(scene.viewLast), Array.from(identity));
});

test("RenderDepthPass draws opaque, decal and depth with the depth technique (EveSpaceScene.cpp:2201-2326)", async () =>
{
  const { EveSpaceScene } = await import("../../npm/dist/trinity/index.js");
  const scene = new EveSpaceScene();
  const context = StubContext();
  const esm = context.GetEffectStateManager();
  const color = StubTarget();
  const depth = StubTarget();
  const normal = StubTarget();
  const calls = [];
  const batchMap = { GetAccumulator: type => ({ type }) };

  esm.SetRenderTarget(0, color);
  esm.SetDepthStencilBuffer(depth);

  context.RenderBatches = (accumulator, techniqueName) => { calls.push(`render:${accumulator.type}:${techniqueName}`); return true; };
  const apply = esm.ApplyStandardStates.bind(esm);
  esm.ApplyStandardStates = mode => { calls.push(`states:${mode}`); return apply(mode); };

  // With a normal map: it is slot 0 for the pass, drawn RM_OPAQUE.
  let boundDuringPass = null;
  const render = context.RenderBatches;
  context.RenderBatches = (...args) => { boundDuringPass ??= context.GetRenderTarget(0).TrinityALImpl_GetObject(); return render(...args); };

  scene.RenderDepthPass(depth, normal, null, context, "Depth", batchMap);

  const opaque = RenderingMode.RM_OPAQUE;
  assert.deepEqual(calls, [
    `states:${opaque}`, `render:${TriBatchType.TRIBATCHTYPE_OPAQUE}:Depth`,
    `states:${opaque}`, `render:${TriBatchType.TRIBATCHTYPE_DECAL}:Depth`,
    `states:${opaque}`, `render:${TriBatchType.TRIBATCHTYPE_DEPTH}:Depth`
  ]);
  assert.equal(boundDuringPass, normal.TrinityALImpl_GetObject());
  assert.equal(context.GetRenderTarget(0).Equals(color), true, "the scene colour is back in slot 0");

  // Without one: depth only.
  calls.length = 0;
  scene.RenderDepthPass(depth, null, null, context, "Depth", batchMap);
  assert.equal(calls[0], `states:${RenderingMode.RM_DEPTH_ONLY}`);

  // Not displayed: nothing.
  calls.length = 0;
  scene.display = false;
  scene.RenderDepthPass(depth, normal, null, context, "Depth", batchMap);
  assert.deepEqual(calls, []);
});


test("SH directional/source refresh precedes textures, and receivers follow batch collection", () => {
  for(const mode of ["active","hidden","absent"]) {
    const calls=[],driver=driverOver(calls),scene=driver.scene;
    const manager=new Tr2ShLightingManager(),refresh=manager.UpdateWithDirectionalLight.bind(manager),sources=manager.UpdateSourceData.bind(manager);
    manager.UpdateWithDirectionalLight=(direction,color)=>{calls.push(["SHSun",Array.from(direction),Array.from(color)]);return refresh(direction,color);};
    manager.UpdateSourceData=()=>{calls.push(["SHSources"]);return sources();};
    scene.display=mode!=="hidden";scene.shLightingManager=mode==="absent"?null:manager;
    const object={AddQuadsToQuadRenderer(){calls.push(["Quads"]);}},cameraParent={},flattened={},planet={};
    scene.objects=[object];scene.cameraAttachmentParent=cameraParent;scene.planets=[planet];scene.sunDirection=[0,-1,0];
    scene.GetRenderables=out=>{calls.push(["GetRenderables"]);out.push(flattened);return out;};
    scene.UpdateShLighting=objects=>calls.push(["SHReceivers",objects]);
    scene.dataTextureMgr={SetVariables(){calls.push(["DataTextures"]);}};
    driver.Execute([ StubTarget() ],null,0,0,rootTimer,StubContext());
    const names=calls.map(([name])=>name);
    if(mode!=="active") {assert.ok(!names.includes("SHSun"));assert.ok(!names.includes("SHReceivers"));continue;}
    assert.deepEqual(calls.find(([name])=>name==="SHSun"),["SHSun",[0,-1,0],[1,1,1]]);
    assert.equal(names.filter(name=>name==="SHSources").length,1);
    assert.ok(names.indexOf("SHSun")<names.indexOf("SHSources"));
    assert.ok(names.indexOf("SHSources")<names.indexOf("DataTextures"));
    assert.ok(names.indexOf("Collect")<names.indexOf("SHReceivers"));
    // GatherBatches (EveSpaceScene.cpp:1563-1575): the renderables are gathered, the objects add their quads, then the batches.
    assert.ok(names.indexOf("GetRenderables")<names.indexOf("Quads"));
    assert.ok(names.indexOf("Quads")<names.indexOf("Collect"));
    // The after-gather publish (cpp:1390-1397); the volumetrics block publishes once earlier too (cpp:1377).
    assert.ok(names.indexOf("SHReceivers")<names.lastIndexOf("UpdateVariableStore"));
    assert.deepEqual(calls.find(([name])=>name==="SHReceivers")[1],[object,cameraParent]);
  }
});

test("retiring one driver preserves the other driver's published SSAO value", async () =>
{
  const {Tr2VariableStore}=await import('../../npm/dist/trinity/index.js');
  const context=StubContext(),target=StubTarget();
  const first=driverOver([]),second=driverOver([]);
  first.Execute([target],null,0,0,rootTimer,context);
  const firstValue=Tr2VariableStore.globalStore().FindVariable('SSAOMap').GetValue().GetTexture();
  const firstBackend=firstValue.TrinityALImpl_GetObject();
  second.Execute([target],null,0,0,rootTimer,context);
  const published=Tr2VariableStore.globalStore().FindVariable('SSAOMap').GetValue();
  const secondBackend=published.GetTexture().TrinityALImpl_GetObject();
  assert.notEqual(firstBackend,secondBackend);
  first.Destruct();first.Destruct();
  assert.equal(firstBackend.IsRegistered(),false);
  assert.equal(Tr2VariableStore.globalStore().FindVariable('SSAOMap').GetValue(),published);
  assert.equal(published.GetTexture().IsValid(),true);
  second.Execute([target],null,0,0,rootTimer,context);
  second.Destruct();assert.equal(secondBackend.IsRegistered(),false);
  target.Destroy();context.Destruct();
});

test("the opaque map is available to scene draws and cleared before post-processing across AA toggles", () =>
{
  // EveSpaceScene.cpp:2749 publishes it; EveSpaceSceneRenderDriver.cpp:604 clears it.
  const driver = driverOver([]);
  const context = StubContext();
  const target = StubTarget();
  const execute = driver.postProcess.Execute.bind(driver.postProcess);
  const transparent = driver.scene.RenderTransparentBatches.bind(driver.scene);
  const store = Tr2VariableStore.globalStore();
  let expectedOpaque = false;
  let draws = 0;

  driver.scene.postprocess = new Tr2PostProcess2();
  driver.scene.RenderTransparentBatches = (...args) =>
  {
    assert.equal(driver._opaqueMapReference.GetTexture().IsValid(), expectedOpaque);
    draws++;
    return transparent(...args);
  };
  driver.postProcess.Execute = (...args) =>
  {
    assert.equal(driver._opaqueMapReference.GetTexture().IsValid(), false, "no stale global at post-process entry");
    const opaqueVariable = store.GetVariable("EveSpaceSceneOpaqueMap");
    if (opaqueVariable) assert.equal(opaqueVariable.GetValue().GetTexture().IsValid(), false);
    assert.equal(Boolean(args[4]?.IsValid()), expectedOpaque, "the post-process still owns the opaque input");
    return execute(...args);
  };

  try
  {
    for (const quality of [ 0, 3, 0, 3, 0, 1 ])
    {
      driver.antiAliasingQuality = quality;
      expectedOpaque = quality >= 2;
      driver.Execute([ target ], null, 0, 0, rootTimer, context);
      assert.equal(driver._opaqueMapReference.GetTexture().IsValid(), false);
    }
    // A forced opaque output remains useful even when AA is disabled.
    driver.antiAliasingQuality = 0;
    driver.forceOpaqueBuffer = true;
    expectedOpaque = true;
    driver.Execute([ target ], null, 0, 0, rootTimer, context);
    assert.equal(draws, 7);
  }
  finally
  {
    driver.Destruct();
    target.Destroy();
    context.Destruct();
  }
});

test("an interrupted transparent pass releases the published opaque-map share", () =>
{
  const driver = driverOver([]);
  const context = StubContext();
  const target = StubTarget();

  driver.antiAliasingQuality = 3;
  driver.scene.RenderTransparentBatches = () =>
  {
    assert.ok(driver._opaqueMapReference.GetTexture().IsValid());
    throw new Error("interrupted scene pass");
  };
  try
  {
    assert.throws(() => driver.Execute([ target ], null, 0, 0, rootTimer, context), /interrupted scene pass/);
    assert.equal(driver._opaqueMapReference.GetTexture().IsValid(), false);
    assert.equal(Tr2VariableStore.globalStore().GetVariable("EveSpaceSceneOpaqueMap").GetValue().GetTexture().IsValid(), false);
  }
  finally
  {
    driver.Destruct();
    target.Destroy();
    context.Destruct();
  }
});

test("an undisplayed scene skips the whole of BeginRender's driver half, as Carbon returns early (cpp:1306-1310)", () =>
{
  const calls = [];
  const driver = driverOver(calls);
  driver.scene.display = false;

  driver.Execute([ StubTarget() ], null, 1, 2, rootTimer, StubContext());

  const names = calls.map(([ name ]) => name);
  for (const step of [ "BlendLightingOverrides", "UpdateFogSettings", "UpdateFogEnvironmentMap", "UpdateVisibility", "GetRenderables", "UpdateVariableStore" ])
  {
    assert.ok(!names.includes(step), `${step} does not run for an undisplayed scene`);
  }
  // The scene update itself still runs (Carbon's Execute updates before BeginRender).
  assert.ok(names.includes("Update"));
});

test("the main pass runs inside its own managed-rendering span (EveSpaceScene.cpp:2713, :2789)", () =>
{
  const calls = [];
  const driver = driverOver(calls);
  const context = StubContext();
  const esm = context.GetEffectStateManager();
  const begin = esm.BeginManagedRendering.bind(esm), end = esm.EndManagedRendering.bind(esm);
  const spans = [];
  esm.BeginManagedRendering = (...args) => { spans.push("begin"); return begin(...args); };
  esm.EndManagedRendering = (...args) => { spans.push("end"); return end(...args); };

  driver.Execute([ StubTarget() ], null, 1, 2, rootTimer, context);

  assert.ok(spans.includes("begin") && spans.includes("end"), "the main pass opens and closes a span");
  assert.equal(esm.IsManagedRendering(), false, "the main pass's span is closed when the frame ends");
});

/** Composes the supported driver entry point: a real job and render-node step. */
function nodeJob(t, driver, context)
{
  const target = new Tr2RenderTarget();
  target.Create(80, 48, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 1, 0, 0, TextureType.TEX_TYPE_2D, context);
  const step = new Tr2StepExecuteRenderNode();
  step.node = driver;
  step.destinationTarget = target;
  step.clearTargetOnFailure = false;
  const job = new TriRenderJob();
  job.steps.push(step);
  t.after(() => { driver.Destruct(); target.Destroy(); });
  return { job, step, target };
}

for (const skipped of [false, "disabled", "hidden"])
{
  test(`render job runs authored background and overlay in Carbon order; main=${skipped || "on"}`, t =>
  {
    const calls = [];
    const driver = driverOver(calls);
    const context = StubContext();
    const { job, step, target } = nodeJob(t, driver, context);
    driver.forceNormalMap = true;
    driver.forceVelocityMap = true;
    driver.forceOpaqueBuffer = true;
    driver.mainPassRenderingEnabled = skipped !== "disabled";
    driver.scene.display = skipped !== "hidden";
    const validations = [];
    const executions = [];
    const trace = [];
    const al = context.GetRenderContextAL();
    const clear = al.Clear.bind(al);
    t.mock.method(al, "Clear", options =>
    {
      trace.push({ name: "clear", options: { ...options }, depth: context.GetDepthStencil() });
      return clear(options);
    });
    const main = driver._RenderMainPass.bind(driver);
    t.mock.method(driver, "_RenderMainPass", (...args) =>
    {
      trace.push({ name: "main-start" });
      const result = main(...args);
      trace.push({ name: "main-end" });
      return result;
    });
    const draw = Tr2Renderer.drawTexture;
    t.mock.method(Tr2Renderer, "drawTexture", (...args) =>
    {
      trace.push({ name: "copy" });
      return draw(...args);
    });
    const normal = () => driver._normalMapReference.GetTexture();
    const node = name => withMethods(t, new Tr2RenderNodeEffect(), {
      Validate(...args) { validations.push({ name, args }); return true; },
      Execute(...args)
      {
        trace.push({ name });
        executions.push({ name, args });
        if (name === "background") assert.equal(context.GetDepthStencil(), null);
        else if (!skipped) assert.ok(normal().IsValid(), "cpp:579-585: normals remain available to overlay");
      }
    });
    driver.background = node("background");
    driver.sceneOverlay = node("overlay");
    const queries = driver.scene.RunLensflareOcclusionQueries;
    driver.scene.RunLensflareOcclusionQueries = (...args) =>
    {
      trace.push({ name: "queries" });
      assert.equal(normal().IsValid(), false, "cpp:584-587: normals unbound before queries");
      return queries(...args);
    };
    const post = driver.postProcess.Execute.bind(driver.postProcess);
    t.mock.method(driver.postProcess, "Execute", (...args) =>
    {
      trace.push({ name: "post" });
      assert.equal(args[0], target.GetRenderTarget(), "step passes Carbon's underlying destination texture");
      assert.equal(executions[0].args[0][0], args[1].Get());
      assert.deepEqual(executions[1].args[0], [args[1].Get(), args[3].Get()]);
      assert.ok(args[4], "cpp:548,570: opaque copy exists with or without main pass");
      assert.equal(normal().IsValid(), false);
      return post(...args);
    });
    assert.equal(job.Run(17, 29, context), TriRenderJob.Status.RJ_DONE);
    const colour = { width: 80, height: 48, depth: 1, mipCount: 1, arraySize: 1, type: TextureType.TEX_TYPE_2D, format: driver.internalPixelFormat };
    assert.deepEqual(validations, [
      { name: "background", args: [[colour], [], 17, 29] },
      { name: "overlay", args: [[colour, { ...colour, format: PixelFormat.PIXEL_FORMAT_R16G16_FLOAT }], [], 17, 29] }
    ], "cpp:326-345: validate each child once, background first");
    for (const { args } of executions)
    {
      assert.deepEqual(args.slice(1, 4), [[], 17, 29]);
      assert.equal(args[4], step._timer, "the step's timer is the root timer (Tr2StepExecuteRenderNode.cpp:49)");
      assert.equal(args[5], context);
    }
    const names = trace.map(x => x.name);
    assert.deepEqual(names.slice(0, 4), ["clear", "background", "clear", "main-start"]);
    assert.equal(trace[0].options.clearColor, true);
    assert.equal(trace[0].options.clearDepth, undefined, "background preclear is TARGET only");
    assert.equal(trace[2].options.clearColor, false);
    assert.equal(trace[2].options.clearDepth, true);
    assert.equal(trace[2].options.depth, 0);
    assert.ok(names.indexOf("copy") < names.indexOf("overlay"), "cpp:548-583: copy precedes overlay");
    assert.ok(names.indexOf("main-end") < names.indexOf("overlay"));
    assert.ok(names.indexOf("overlay") < names.indexOf("queries"));
    assert.ok(names.indexOf("queries") < names.indexOf("post"));
  });
}

test("render job without background clears target and depth; overlay keeps its empty velocity slot", t =>
{
  const driver = driverOver([]);
  const context = StubContext();
  const { job } = nodeJob(t, driver, context);
  driver.antiAliasingQuality = EveSpaceSceneRenderDriver.AntiAliasingQuality.Disabled;
  const clears = [];
  const al = context.GetRenderContextAL();
  const clear = al.Clear.bind(al);
  t.mock.method(al, "Clear", options => { clears.push(options); return clear(options); });
  let executed = false;
  driver.sceneOverlay = withMethods(t, new Tr2RenderNodeEffect(), {
    Validate() { return true; },
    Execute(destinations) { executed = true; assert.equal(destinations.length, 2); assert.equal(destinations[1], null); }
  });
  assert.equal(job.Run(1, 2, context), TriRenderJob.Status.RJ_DONE);
  assert.ok(executed);
  assert.equal(clears[0].clearColor, true);
  assert.equal(clears[0].clearDepth, true);
});

for (const failing of ["background", "sceneOverlay"])
{
  test(`render job skips the frame when ${failing} fails validation`, t =>
  {
    const calls = [];
    const driver = driverOver(calls);
    const context = StubContext();
    const { job } = nodeJob(t, driver, context);
    const seen = [];
    for (const name of ["background", "sceneOverlay"])
    {
      driver[name] = withMethods(t, new Tr2RenderNodeEffect(), {
        Validate() { seen.push(name); return name !== failing; },
        Execute() { assert.fail("failed validation must prevent all child execution"); }
      });
    }
    t.mock.method(driver, "Execute", () => assert.fail("render step must not enter driver Execute"));
    assert.equal(job.Run(3, 5, context), TriRenderJob.Status.RJ_FAILED);
    assert.deepEqual(seen, failing === "background" ? ["background"] : ["background", "sceneOverlay"]);
    assert.deepEqual(calls, []);
  });
}

test("render job bypasses child validation when rendering is disabled but still updates simulation", t =>
{
  const calls = [];
  const driver = driverOver(calls, { enableRendering: false });
  const context = StubContext();
  const { job } = nodeJob(t, driver, context);
  driver.background = driver.sceneOverlay = withMethods(t, new Tr2RenderNodeEffect(), {
    Validate() { assert.fail("cpp:306-309: disabled rendering bypasses children"); },
    Execute() { assert.fail("disabled rendering does not draw children"); }
  });
  assert.equal(job.Run(13, 19, context), TriRenderJob.Status.RJ_DONE);
  assert.deepEqual(calls.map(x => x[0]), ["SetCamera", "Update"]);
});

test("the driver is a device resource: registered on construction, unregistered by Destruct (Tr2DeviceResource.cpp:10-18)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();

  assert.ok(TriDevice.GetResourcesRegistered().includes(driver));
  // Carbon OnPrepareResources (EveSpaceSceneRenderDriver.cpp:176-179) creates nothing.
  assert.equal(driver._OnPrepareResources(), true);
  assert.equal(driver.PrepareResources(), true);
  // GetDescription is the base's: the driver does not override it.
  assert.equal(driver.GetDescription(), "<Unknown>");

  driver.Destruct();
  assert.equal(TriDevice.GetResourcesRegistered().includes(driver), false);
});

test("ReleaseResources deletes the upscaling context only for exactly TRISTORAGE_ALL (cpp:167-174)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();
  const detached = [];
  const context = { GetID: () => 7, SetHudLessTexture(texture) { detached.push(texture); } };

  driver._upscalingContext = context;
  driver.ReleaseResources(TriStorageFlags.TRISTORAGE_VIDEOMEMORY);
  assert.equal(driver._upscalingContext, context);
  assert.deepEqual(detached, []);

  driver.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  assert.equal(driver._upscalingContext, null);
  assert.deepEqual(detached, [ null ], "DeleteUpscalingContext detaches the HUD-less texture (cpp:48-56)");

  driver.Destruct();
});

test("scene is a property over GetScene/SetScene, backed by the persist-only member (_Blue.cpp:78-84)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();
  const first = sceneRecording([]);
  const second = sceneRecording([]);

  assert.equal(driver.GetScene(), null);

  driver.SetScene(first);
  assert.equal(driver.GetScene(), first);
  assert.equal(driver.scene, first);
  assert.equal(driver._scene, first);

  driver.scene = second;
  assert.equal(driver.GetScene(), second);

  // SetScene returns early for the scene already held (cpp:760-767).
  driver.SetScene(second);
  assert.equal(driver._scene, second);

  driver.scene = null;
  assert.equal(driver.GetScene(), null);

  driver.Destruct();
});

test("debugMode toggles the pool's debug mode, forwarding only on change (cpp:742-753)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();
  const forwarded = [];
  const setDebugMode = driver._gpuResourcePool.SetDebugMode.bind(driver._gpuResourcePool);
  driver._gpuResourcePool.SetDebugMode = (enable) => { forwarded.push(enable); return setDebugMode(enable); };

  assert.equal(driver.debugMode, false);
  assert.equal(driver.GetDebugMode(), false);

  driver.debugMode = true;
  assert.equal(driver.debugMode, true);
  assert.equal(driver._gpuResourcePool.GetDebugMode(), true);

  driver.SetDebugMode(true);
  assert.deepEqual(forwarded, [ true ], "an unchanged mode is not forwarded");

  driver.SetDebugMode(false);
  assert.equal(driver.GetDebugMode(), false);
  assert.deepEqual(forwarded, [ true, false ]);

  driver.Destruct();
});

test("GetAllTempTextures wraps every pooled temp texture in a Tr2TextureReference (cpp:725-740)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();

  assert.deepEqual(driver.GetAllTempTextures(), []);

  const pool = driver._gpuResourcePool;
  MainStubContext();
  const first = pool.GetTempTexture__WidthHeight("first", 4, 4, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);
  const second = pool.GetTempTexture__WidthHeight("second", 8, 2, PixelFormat.PIXEL_FORMAT_R16G16_FLOAT, Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);

  const references = driver.GetAllTempTextures();

  assert.equal(references.length, 2);
  assert.ok(references[0].GetTexture().Equals(first.Get()));
  assert.ok(references[1].GetTexture().Equals(second.Get()));
  assert.deepEqual(references.map(reference => [ reference.GetWidth(), reference.GetHeight() ]), [ [ 4, 4 ], [ 8, 2 ] ]);

  pool.Free(first);
  pool.Free(second);
  driver.Destruct();
});

test("the driver's by-value pool is deleted by its member release (EveSpaceSceneRenderDriver.h:188)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();
  const pool = driver._gpuResourcePool;
  TriDevice.RegisterResource(pool);
  driver.Destruct();
  assert.equal(TriDevice.GetResourcesRegistered().includes(pool), false);
  assert.equal(driver._gpuResourcePool, null);
});

test("the driver hands its lightingQuality to the light manager before the gather (PrepareLightManager, cpp:919-927)", async () =>
{
  const { EveSpaceScene, Tr2LightManager } = await import("../../npm/dist/trinity/index.js");
  const calls = [];
  const driver = driverOver(calls);
  const gathered = [];
  driver.scene.GatherDynamicLights = () => gathered.push(Tr2LightManager.getInstance().GetLightingQuality());
  driver.lightingQuality = 0;

  // The process-wide manager, created first so the driver's GetOrCreateInstance returns it.
  const manager = Tr2LightManager.getOrCreateInstance("");
  const dynamic = EveSpaceScene.eveSpaceSceneDynamicLighting;
  EveSpaceScene.eveSpaceSceneDynamicLighting = true;
  try
  {
    driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
    assert.equal(manager.GetLightingQuality(), 0, "SetLightingQuality( m_settings.lightingQuality ), cpp:925");
    assert.deepEqual(gathered, [ 0 ], "set before the lights are gathered");
  }
  finally
  {
    EveSpaceScene.eveSpaceSceneDynamicLighting = dynamic;
    Tr2LightManager.deleteInstance();
    driver.Destruct();
  }
});

test("the driver sets the light views before the gather, then binds the main view's buffers (cpp:571-573, 682-689, 861-884)", async () =>
{
  const { EveSpaceScene, Tr2LightManager } = await import("../../npm/dist/trinity/index.js");
  const driver = driverOver([]);
  const order = [];
  driver.scene.GatherDynamicLights = () => order.push([ "GatherDynamicLights" ]);

  const manager = Tr2LightManager.getOrCreateInstance("");
  const setViews = manager.SetViews;
  manager.SetViews = function (frustums, renderContext)
  {
    order.push([ "SetViews", frustums.length, frustums[0] ]);
    return setViews.call(this, frustums, renderContext);
  };
  manager.BindViewBuffers = view => order.push([ "BindViewBuffers", view ]);
  const dynamic = EveSpaceScene.eveSpaceSceneDynamicLighting;
  EveSpaceScene.eveSpaceSceneDynamicLighting = true;
  try
  {
    driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
    assert.deepEqual(order.map(call => call[0]), [ "SetViews", "GatherDynamicLights", "BindViewBuffers" ]);
    assert.equal(order[0][1], 1, "the main view only, until the faces have views");
    assert.equal(order[0][2], driver.scene.updateContext.GetFrustum(), "the main view's frustum");
    assert.equal(order[2][1], manager._views[Tr2LightManager.MAIN_VIEW]);
    assert.equal(driver._mainLightView, manager._views[Tr2LightManager.MAIN_VIEW], "kept for the frame's passes");
  }
  finally
  {
    EveSpaceScene.eveSpaceSceneDynamicLighting = dynamic;
    Tr2LightManager.deleteInstance();
    driver.Destruct();
  }
});

test("eveReflectionSetting sets the driver's reflectionQuality, which reaches the light manager (cpp:303-325, :926)", async () =>
{
  const { EveSpaceScene, Tr2LightManager, ReflectionSetting } = await import("../../npm/dist/trinity/index.js");
  const { blue } = await import("../../npm/dist/blue/index.js");
  const { ReflectionQuality } = await import("../../npm/dist/trinity/core/lighting/enums.js");
  const driver = driverOver([]);
  driver.scene.GatherDynamicLights = () => {};
  assert.equal(driver.reflectionQuality, ReflectionQuality.OFF, "Carbon's default (h:54)");

  const manager = Tr2LightManager.getOrCreateInstance("");
  const setting = blue.settings.eveReflectionSetting;
  const dynamic = EveSpaceScene.eveSpaceSceneDynamicLighting;
  EveSpaceScene.eveSpaceSceneDynamicLighting = true;
  try
  {
    for (const [ reflection, quality ] of [
      [ ReflectionSetting.REFLECTION_SETTING_OFF, ReflectionQuality.OFF ],
      [ ReflectionSetting.REFLECTION_SETTING_LOW, ReflectionQuality.LOW ],
      [ ReflectionSetting.REFLECTION_SETTING_MEDIUM, ReflectionQuality.MEDIUM ],
      [ ReflectionSetting.REFLECTION_SETTING_HIGH, ReflectionQuality.HIGH ],
      [ ReflectionSetting.REFLECTION_SETTING_ULTRA, ReflectionQuality.ULTRA ]
    ])
    {
      blue.settings.eveReflectionSetting = reflection;
      driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
      assert.equal(driver.reflectionQuality, quality, `setting ${reflection}`);
      assert.equal(manager._reflectionQuality, quality, "SetReflectionQuality( m_settings.reflectionQuality ), cpp:926");
    }

    // A value outside the switch leaves the quality as it was (cpp:324-325).
    blue.settings.eveReflectionSetting = 42;
    driver._PropagateSettings();
    assert.equal(driver.reflectionQuality, ReflectionQuality.ULTRA);
  }
  finally
  {
    blue.settings.eveReflectionSetting = setting;
    EveSpaceScene.eveSpaceSceneDynamicLighting = dynamic;
    Tr2LightManager.deleteInstance();
    driver.Destruct();
  }
});

test("the reflection faces draw lens flares only at ULTRA reflection quality, with lensflaresInReflections (cpp:846)", async () =>
{
  const { EveSpaceScene } = await import("../../npm/dist/trinity/index.js");
  const { ReflectionQuality } = await import("../../npm/dist/trinity/core/lighting/enums.js");
  const calls = [];
  const driver = driverOver(calls);
  const passes = [];
  driver.scene.RenderReflectionPass = (...args) => passes.push(args[3]);
  const lensflares = EveSpaceScene.lensflaresInReflections;
  try
  {
    for (const quality of [ ReflectionQuality.HIGH, ReflectionQuality.ULTRA ])
    {
      driver._PropagateSettings = () => { driver.reflectionQuality = quality; };
      driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
    }
    EveSpaceScene.lensflaresInReflections = false;
    driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
    assert.deepEqual(passes, [ false, true, false ]);
  }
  finally
  {
    EveSpaceScene.lensflaresInReflections = lensflares;
    driver.Destruct();
  }
});

test("SetSettings replaces every Settings member; the record holds Carbon's defaults (h:46-78)", () =>
{
  const settings = new EveSpaceSceneRenderDriver.Settings();

  assert.equal(settings.shadowQuality, 2, "SHADOW_HIGH");
  assert.equal(settings.antiAliasingQuality, EveSpaceSceneRenderDriver.AntiAliasingQuality.High);
  assert.equal(settings.aoQuality, EveSpaceSceneRenderDriver.AmbientOcclusionQuality.High);
  assert.equal(settings.postProcessingQuality, EveSpaceSceneRenderDriver.Quality.HIGH);
  assert.equal(settings.volumetricQuality, EveSpaceSceneRenderDriver.Tr2VolumerticQuality.High);
  assert.equal(settings.lightingQuality, 2, "LightingQuality::HIGH");
  assert.deepEqual(Array.from(settings.clearColor), [ 0, 0, 0, 1 ]);
  assert.equal(settings.enableUpscaling, true);
  assert.equal(settings.enableDistortion, true);
  assert.equal(settings.visualizeMethod, EveSpaceSceneRenderDriver.EveVisualizeMethod.VM_NONE);

  const driver = new EveSpaceSceneRenderDriver();
  const clearColor = driver.clearColor;
  settings.clearColor[0] = 0.5;
  settings.forceNormalMap = true;
  settings.showFPS = true;
  settings.lightingQuality = 0;

  driver.SetSettings(settings);

  for (const name of [ "shadowQuality", "antiAliasingQuality", "aoQuality", "postProcessingQuality", "volumetricQuality",
    "lightingQuality", "forceOpaqueBuffer", "forceNormalMap", "forceVelocityMap", "enableUpscaling", "enableDistortion", "showFPS", "visualizeMethod" ])
  {
    assert.equal(driver[name], settings[name], name);
  }
  assert.equal(driver.clearColor, clearColor, "the colour is copied by value");
  assert.deepEqual(Array.from(driver.clearColor), [ 0.5, 0, 0, 1 ]);

  driver.Destruct();
});

test("Validate sets up upscaling and the render size is the display size without a context (cpp:321-324, 393-402)", () =>
{
  const driver = driverOver([]);

  driver.enableUpscaling = true;
  assert.equal(driver.Validate([{ width: 32, height: 16 }]), true);
  // Every AL backend's CreateUpscalingContext creates none.
  assert.equal(driver._upscalingContext, null);
  assert.deepEqual({ ...driver._GetRenderSize({ width: 32, height: 16 }) }, { width: 32, height: 16 });

  // With a context, its render dimensions win; disabling upscaling deletes it.
  const detached = [];
  driver._upscalingContext = {
    GetID: () => 3,
    GetDisplayDimensions: () => ({ width: 32, height: 16 }),
    GetRenderDimensions: () => ({ width: 16, height: 8 }),
    SetHudLessTexture(texture) { detached.push(texture); }
  };
  const render = driver._GetRenderSize({ width: 32, height: 16 });
  assert.deepEqual([ render.width, render.height ], [ 16, 8 ]);

  driver.enableUpscaling = false;
  assert.equal(driver.Validate([{ width: 32, height: 16 }]), true);
  assert.equal(driver._upscalingContext, null);
  assert.deepEqual(detached, [ null ]);

  driver.Destruct();
});

test("a custom stencil format gives the depth pass a custom stencil target, published as SpaceSceneCustomStencil (cpp:516-523, 687-700)", () =>
{
  const calls = [];
  const driver = driverOver(calls);

  // PIXEL_FORMAT_UNKNOWN (Carbon's default, h:144): none.
  driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
  assert.equal(calls.find(([ name ]) => name === "RenderDepthPass")[3], null);

  calls.length = 0;
  driver.customStencilFormat = PixelFormat.PIXEL_FORMAT_R8_UINT;
  let published = null;
  let formatAtDepthPass = null;
  const depthPass = driver.scene.RenderDepthPass;
  driver.scene.RenderDepthPass = function (depthMap, normalMap, customStencil, ...rest)
  {
    formatAtDepthPass = customStencil ? customStencil.GetFormat() : null;
    return depthPass.call(this, depthMap, normalMap, customStencil, ...rest);
  };
  const store = Tr2VariableStore.globalStore();
  const register = store.RegisterVariableInternal.bind(store);
  store.RegisterVariableInternal = (name, type, value) =>
  {
    if (name === "SpaceSceneCustomStencil") published = value.GetTexture().IsValid();
    return register(name, type, value);
  };
  try
  {
    driver.Execute([ StubTarget() ], null, 0, 0, rootTimer, StubContext());
  }
  finally
  {
    delete store.RegisterVariableInternal;
  }

  const customStencil = calls.find(([ name ]) => name === "RenderDepthPass")[3];
  assert.notEqual(customStencil, null);
  assert.equal(formatAtDepthPass, PixelFormat.PIXEL_FORMAT_R8_UINT);
  assert.equal(published, true);
  // Emptied when Execute returns (cpp:523).
  assert.equal(driver._customStencilReference.GetTexture().IsValid(), false);

  driver.Destruct();
});

test("post quality follows the driver and visualization temporarily forces LOW", () =>
{
  const driver = driverOver([]);
  const quality = EveSpaceSceneRenderDriver.Quality;
  for (const requested of [ quality.LOW, quality.MEDIUM, quality.HIGH ])
  {
    driver.postProcessingQuality = requested;
    driver._PropagateSettings();
    assert.equal(driver.postProcess.GetPostProcessingQuality(), requested);
  }
  driver.visualizeMethod = 1;
  driver._PropagateSettings();
  assert.equal(driver.postProcess.GetPostProcessingQuality(), quality.LOW);
  assert.equal(driver.postProcessingQuality, quality.HIGH, "visualization preserves the user's setting");
  driver.visualizeMethod = EveSpaceSceneRenderDriver.EveVisualizeMethod.VM_NONE;
  driver._PropagateSettings();
  assert.equal(driver.postProcess.GetPostProcessingQuality(), quality.HIGH);
});

for (const attachmentCount of [ 0, 1, 2, 3, 4 ])
{
  test(`BeginRenderPass clears every unused target after ${attachmentCount} colour attachments`, () =>
  {
    // Carbon 8122108a: every old target must be released, including slot 2.
    const targets = Array.from({ length: 4 }, () => ({}));
    const attachments = Array.from({ length: attachmentCount }, () => ({}));
    const depth = {};
    let boundDepth;
    let viewportSet = false;
    const esm = {
      SetRenderTarget(index, target) { targets[index] = target; },
      SetDepthStencilBuffer(target) { boundDepth = target; },
      SetFullScreenViewport() { viewportSet = true; }
    };

    EveSpaceSceneRenderDriver.prototype._BeginRenderPass.call(null, esm, attachments, depth);

    assert.deepEqual(targets, [ ...attachments, ...new Array(4 - attachmentCount).fill(null) ]);
    assert.equal(boundDepth, depth);
    assert.equal(viewportSet, true);
  });
}

test("the driver creates its distortion effect, the one the distortion pass draws with (cpp:152-153)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();
  assert.ok(driver.distortionEffect, "the READ attribute is the created effect, not null");
  assert.equal(driver.distortionEffect.effectFilePath.toLowerCase(), "res:/graphics/effect/managed/space/postprocess/distortion.fx");
});

test("after the 3D UI each tools scene updates, then renders (cpp:605-612)", () =>
{
  // ITr2Scene is an ITr2Updateable (ITr2Scene.h), so Carbon's BlueCastPtr to it always succeeds for a scene.
  const calls = [];
  class ToolScene extends ITr2Scene
  {
    Render() { calls.push([ "Render", this.label ]); }
    Update(realTime, simTime) { calls.push([ "Update", this.label, realTime, simTime ]); }
  }
  meta.define({ name: "SceneRenderDriverTestToolScene", inherit: [ ITr2Scene ], interfaces: [ ITr2Scene ] })(ToolScene);
  const driver = driverOver(calls);
  for (const label of [ "first", "second" ])
  {
    const scene = new ToolScene();
    scene.label = label;
    driver.toolsScenes.push(scene);
  }

  driver.Execute([ StubTarget() ], null, 3, 4, rootTimer, StubContext());

  const names = calls.map(([ name ]) => name);
  const ui = names.indexOf("Render3DUI");
  assert.deepEqual(calls.slice(ui + 1).filter(([ name ]) => name === "Update" || name === "Render"),
    [ [ "Update", "first", 3, 4 ], [ "Render", "first" ], [ "Update", "second", 3, 4 ], [ "Render", "second" ] ]);
});

test("with showFPS the frame statistics step runs after the 3D UI and the tools scenes (cpp:618-621)", () =>
{
  const calls = [];
  const driver = driverOver(calls);
  driver.fpsRenderer = { Execute: (realTime, simTime, context) => calls.push([ "Fps", realTime, simTime, context ]) };
  const context = StubContext();

  driver.Execute([ StubTarget() ], null, 3, 4, rootTimer, context);
  assert.equal(calls.some(([ name ]) => name === "Fps"), false, "off by default");

  driver.showFPS = true;
  calls.length = 0;
  driver.Execute([ StubTarget() ], null, 3, 4, rootTimer, context);
  const names = calls.map(([ name ]) => name);
  assert.ok(names.indexOf("Fps") > names.indexOf("Render3DUI"));
  assert.deepEqual(calls.find(([ name ]) => name === "Fps"), [ "Fps", 3, 4, context ]);
});
