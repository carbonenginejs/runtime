import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { quat } from "../../npm/dist/global/math/quat.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import * as core from "../../npm/dist/trinity/core/index.js";
import * as generatedCore from "../../npm/dist/trinity/generated/trinityCore/index.js";
import * as trinity from "../../npm/dist/trinity/index.js";
import * as alStub from "../../npm/dist/trinityal/index.js";
import * as consts from "../../npm/dist/trinityal/consts/index.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { InitializeTrinityStub } from "../support/trinityStub.js";
const { fieldRow } = classRows(ClassInfo);

// The renderer clock reads trinity.device.
InitializeTrinityStub();


const EPSILON = 1e-5;

function assertArrayNear(actual, expected, message, epsilon = EPSILON)
{
  assert.equal(actual.length, expected.length, `${message} length`);
  for (let index = 0; index < expected.length; index++)
  {
    assert.ok(Math.abs(actual[index] - expected[index]) <= epsilon,
      `${message}[${index}]: expected ${expected[index]}, received ${actual[index]}`);
  }
}

test("Tr2ShadowMap is one maintained CPU producer with Carbon defaults", () =>
{
  const shadowMap = new core.Tr2ShadowMap();
  assert.equal(trinity.Tr2ShadowMap, core.Tr2ShadowMap);
  assert.equal("Tr2ShadowMap" in generatedCore, false);
  assert.equal(
    existsSync(new URL("../../src/trinity/generated/trinityCore/Tr2ShadowMap.js", import.meta.url)),
    false
  );

  assert.equal(shadowMap.size, 2048);
  assert.equal(shadowMap.splitCount, 16);
  assert.equal(shadowMap.disableShimmer, true);
  assert.equal(shadowMap.debugColorSplit, false);
  assert.equal(shadowMap.shadowSplitMode, core.Tr2ShadowMap.ShadowSplitMode.STATIC);
  assert.deepEqual(
    Array.from({ length: 16 }, (_value, index) => shadowMap.splitValues[index]),
    [
      25, 75, 150, 300, 600, 1200, 2400, 4800,
      9600, 19200, 38400, 76800, 153600, 307200, 614400, 1228800
    ]
  );
  assert.equal(shadowMap.GetShadowMapWidth(), 8);
  assert.equal(shadowMap.GetShadowMapHeight(), 2);
  assert.equal(shadowMap.GetUseDenoiser(), true);
  assert.equal(shadowMap.cascadeEffect.GetEffectPathName(),
    "res:/graphics/effect/managed/space/system/ShadowDepth.fx");
  assert.ok(shadowMap.cascadeEffect.GetResourceByName("EveSpaceSceneCascadedShadowMap"));
  assert.ok(shadowMap.cascadeEffect.GetResourceByName("DepthMap"));
  assert.equal(VarEntry.typeNameOf(fieldRow(core.Tr2ShadowMap, "size")), "uint32");
  const globalStore = core.Tr2VariableStore.globalStore();
  assert.ok(globalStore.FindLocalVariable("EveSpaceSceneShadowMap"));
  assert.ok(globalStore.FindLocalVariable("EveSpaceSceneCascadedShadowMap"));

  const data = shadowMap.perSplitData;
  assert.equal(data.ShadowMapValues.length, 4);
  assert.equal(data.ShadowMatrixVal.length, 16);
  assert.equal(data.CascadeRanges.length, 16);
  // CE-380, fixed upstream in trinity 25aac7a14: the constructor sets the split count (Tr2ShadowMap.cpp:40).
  assert.deepEqual(Array.from(data.SplitInfo), [ 16, 0, 0, 0 ], "constructor stamps the split count");
  for (const matrix of data.ShadowMatrixVal)
  {
    assert.deepEqual(Array.from(matrix), Array.from(mat4.create()));
  }
});

test("each SplitNr row is an element row on splitValues (Tr2ShadowMap_Blue.cpp:67-178)", () =>
{
  const rows = ClassInfo.exposeToBlue(core.Tr2ShadowMap).GetEntries(ClassInfo.allEditFlags, ClassInfo.RowMask.BLUE).filter(row => row.name.startsWith("SplitNr"));
  assert.deepEqual(rows.map(row => [ row.name, row.key, row.index ]), Array.from({ length: 16 }, (_value, index) => [ `SplitNr${index}`, "splitValues", index ]));
});

test("setup, notification, and dynamic split transitions preserve Carbon behavior", () =>
{
  const shadowMap = new core.Tr2ShadowMap();
  shadowMap.Setup(1024, 4, false);
  assert.equal(shadowMap.size, 1024);
  assert.equal(shadowMap.splitCount, 4);
  assert.equal(shadowMap.perSplitData.SplitInfo[0], 4);
  assert.equal(shadowMap.denoiser, null);
  assert.equal(shadowMap.GetUseDenoiser(), false);

  shadowMap.Setup(1024, 4, true);
  assert.equal(shadowMap.GetUseDenoiser(), true);
  assert.equal(shadowMap.denoiser, null, "Setup never recreates a discarded denoiser");
  assert.throws(() => shadowMap.Setup(1024, 17, true), /at most 16/u);

  // Carbon OnModified matches the notified members (Tr2ShadowMap.cpp:66-93).
  shadowMap.debugColorSplit = true;
  shadowMap.shadowSplitMode = core.Tr2ShadowMap.ShadowSplitMode.DYNAMIC;
  shadowMap.OnModified("debugColorSplit");
  shadowMap.OnModified("shadowSplitMode");
  assert.equal(shadowMap.cascadeEffect.GetOption("SHADOW_DEBUG_MODE"), "SDM_COLOR");
  shadowMap.UpdateSplitValues(25, 400);
  assertArrayNear(
    [ shadowMap.splitValues[0], shadowMap.splitValues[1], shadowMap.splitValues[2], shadowMap.splitValues[3] ],
    [ 50, 100, 200, 400 ],
    "geometric splits"
  );

  shadowMap.shadowSplitMode = core.Tr2ShadowMap.ShadowSplitMode.MANUAL;
  shadowMap.OnModified("shadowSplitMode");
  shadowMap.splitValues[0] = 123;
  shadowMap.UpdateSplitValues(10, 1000);
  assert.equal(shadowMap.splitValues[0], 123, "manual mode preserves authored values");

  shadowMap.shadowSplitMode = core.Tr2ShadowMap.ShadowSplitMode.STATIC;
  shadowMap.debugColorSplit = false;
  shadowMap.OnModified("shadowSplitMode");
  shadowMap.OnModified("debugColorSplit");
  assert.equal(shadowMap.splitValues[0], 25);
  assert.equal(shadowMap.cascadeEffect.GetOption("SHADOW_DEBUG_MODE"), "SDM_NONE");
  // Another member's notification only refreshes the split count, as Carbon's does.
  shadowMap.cascadeEffect.SetOption("SHADOW_DEBUG_MODE", "SDM_COLOR");
  shadowMap.OnModified("splitCount");
  assert.equal(shadowMap.cascadeEffect.GetOption("SHADOW_DEBUG_MODE"), "SDM_COLOR");
});

test("a written split count is clamped to 1-16 and resets the dynamic clip range (trinity 25aac7a14)", () =>
{
  const shadowMap = new core.Tr2ShadowMap();
  shadowMap._lastNearClip = 5;
  shadowMap._lastFarClip = 50;
  shadowMap.splitCount = 0;
  shadowMap.OnModified("splitCount");
  assert.equal(shadowMap.splitCount, 1);
  assert.equal(shadowMap.perSplitData.SplitInfo[0], 1);
  assert.deepEqual([ shadowMap._lastNearClip, shadowMap._lastFarClip ], [ 0, 0 ]);
  shadowMap.splitCount = 20;
  shadowMap.OnModified("splitCount");
  assert.equal(shadowMap.splitCount, 16);
});

test("the slots past the split count repeat the last split (trinity 25aac7a14)", () =>
{
  const shadowMap = new core.Tr2ShadowMap();
  shadowMap.Setup(1024, 2, false);
  shadowMap.UpdateSplitValues(25, 400);
  for (let split = 0; split < 2; split++) shadowMap.SetupShadowSplit(split, mat4.create(), [ 0.3, -1, 0.4 ], 2, -0.8, 1.2, 0.9, -1.1);
  const data = shadowMap.perSplitData;
  for (let unused = 2; unused < 16; unused++)
  {
    assert.equal(data.ShadowMapValues[unused >> 2][unused & 3], data.ShadowMapValues[0][1]);
    assert.deepEqual(Array.from(data.CascadeRanges[unused]), Array.from(data.CascadeRanges[1]));
    assert.deepEqual(Array.from(data.ShadowMatrixVal[unused]), Array.from(data.ShadowMatrixVal[1]));
  }
});

test("SetupShadowSplit keeps logical matrices and reverses Carbon compositions", () =>
{
  const shadowMap = new core.Tr2ShadowMap();
  shadowMap.Setup(1024, 4, true);
  shadowMap.shadowSplitMode = core.Tr2ShadowMap.ShadowSplitMode.DYNAMIC;
  shadowMap._OnNotifyMember();
  shadowMap.UpdateSplitValues(25, 400);
  shadowMap.disableShimmer = false;

  const rotation = quat.setAxisAngle(
    quat.create(),
    vec3.normalize(vec3.create(), [ 0.3, 1, -0.2 ]),
    0.47
  );
  const inverseView = mat4.fromRotationTranslation(mat4.create(), rotation, [ 11, -7, 23 ]);
  const setup = shadowMap.SetupShadowSplit(
    0,
    inverseView,
    [ 0.3, -1, 0.4 ],
    2,
    -0.8,
    1.2,
    0.9,
    -1.1
  );

  assert.equal(shadowMap.perSplitData.ShadowMapValues[0][0], 50);
  assertArrayNear(setup.aabb.min,
    [ -61.905731201171875, -71.11385345458984, -42.22289276123047 ], "aabb min", 1e-4);
  assertArrayNear(setup.aabb.max,
    [ 62.21284103393555, 18.7183780670166, 52.9122428894043 ], "aabb max", 1e-4);
  assertArrayNear(shadowMap.perSplitData.CascadeRanges[0],
    [ 124.11857604980469, 89.83222961425781, 95.1351318359375, 0 ], "range", 1e-4);
  assertArrayNear(setup.lightViewProjection, [
    0.015522697940468788, 1.288559120515842e-10, 0.002820494817569852, 0,
    0.0040144906379282475, -0.008268539793789387, -0.009401649236679077, 0,
    -0.0016057962784543633, -0.02067134901881218, 0.0037606596015393734, 0,
    0.0024743261747062206, -0.5832592248916626, 0.5561798214912415, 1
  ], "logical light-view projection", 1e-5);
  assertArrayNear(
    shadowMap.perSplitData.ShadowMatrixVal[0],
    setup.lightViewProjection,
    "stored matrix is logical, not pre-transposed"
  );
  const projection = mat4.fromValues(
    2 * 2 / (1.2 * 2 - -0.8 * 2), 0, 0, 0,
    0, -2 * 2 / (-1.1 * 2 - 0.9 * 2), 0, 0,
    1 + 2 * (-0.8 * 2) / (1.2 * 2 - -0.8 * 2),
    -1 - 2 * (0.9 * 2) / (-1.1 * 2 - 0.9 * 2),
    50 / (2 - 50), -1,
    0, 0, 2 * 50 / (2 - 50), 0
  );
  const expectedInvViewProj = mat4.multiply(
    mat4.create(),
    inverseView,
    mat4.invert(mat4.create(), projection)
  );
  assertArrayNear(
    setup.invViewProj,
    expectedInvViewProj,
    "Carbon inverse-projection * inverse-view reverses for gl-matrix"
  );
  assertArrayNear(setup.shadowFrustum.boundsMin, setup.aabb.min, "frustum min");
  assertArrayNear(setup.shadowFrustum.boundsMax, setup.aabb.max, "frustum max");
  const sameBorrowedSetup = shadowMap.SetupShadowSplit(
    0,
    inverseView,
    [ 0.3, -1, 0.4 ],
    2,
    -0.8,
    1.2,
    0.9,
    -1.1
  );
  assert.equal(sameBorrowedSetup, setup, "one allocation-free result is reused per split");
  assert.throws(() => shadowMap.SetupShadowSplit(4, inverseView, [ 0, -1, 0 ], 1, -1, 1, 1, -1),
    /invalid split index/u);
});

test("disableShimmer snaps each split to a texel-aligned cube", () =>
{
  const shadowMap = new core.Tr2ShadowMap();
  shadowMap.Setup(2048, 1, true);
  shadowMap.shadowSplitMode = core.Tr2ShadowMap.ShadowSplitMode.MANUAL;
  shadowMap._OnNotifyMember();
  shadowMap.splitValues[0] = 200;
  const setup = shadowMap.SetupShadowSplit(0, mat4.create(), [ 0.25, -1, 0.5 ], 2, -1, 1, 1, -1);
  const range = shadowMap.perSplitData.CascadeRanges[0];
  assert.ok(range[0] > 0);
  assertArrayNear(range, [ range[0], range[0], range[0], 0 ], "cube range", 1e-4);
  const texelSize = range[0] / shadowMap.size;
  const centerX = (setup.aabb.min[0] + setup.aabb.max[0]) * 0.5;
  const centerY = (setup.aabb.min[1] + setup.aabb.max[1]) * 0.5;
  assert.ok(Math.abs(centerX / texelSize - Math.round(centerX / texelSize)) <= 1e-4);
  assert.ok(Math.abs(centerY / texelSize - Math.round(centerY / texelSize)) <= 1e-4);
});

test("shadow rendering sets its own device state, as Carbon's does", () =>
{
  // Carbon puts these on Tr2ShadowMap itself (Tr2ShadowMap.cpp:226-276). The port
  // had routed all four through an invented executor installed on the render
  // context, so this asserts the state each one actually sets.
  const calls = [];
  const texture = { GetWidth: () => 4096, GetHeight: () => 2048 };
  const handle = { IsValid: () => true, Get: () => texture };

  const esm = {
    PushViewport() { calls.push("PushViewport"); },
    PopViewport() { calls.push("PopViewport"); },
    PushRenderTarget__TextureAL() { calls.push("PushRenderTarget__TextureAL"); },
    PopRenderTarget() { calls.push("PopRenderTarget"); },
    PushDepthStencilBuffer__TextureAL(value) { calls.push([ "PushDepthStencilBuffer__TextureAL", value ]); },
    PopDepthStencilBuffer() { calls.push("PopDepthStencilBuffer"); },
    UpdateRenderTargetViewport(w, h) { calls.push([ "UpdateRenderTargetViewport", w, h ]); },
    SetViewport(viewport) { calls.push([ "SetViewport", viewport ]); }
  };

  const renderContext = {
    GetEffectStateManager: () => esm,
    Clear(options) { calls.push([ "Clear", options ]); return true; },
    SetReadOnlyDepth(enable) { calls.push([ "SetReadOnlyDepth", enable ]); return true; }
  };

  const borrowed = [];
  const gpuResourcePool = {
    GetTempTexture__WidthHeight(name, ...rest) { borrowed.push([ name, ...rest ]); return handle; }
  };

  const shadowMap = new core.Tr2ShadowMap();

  assert.equal(shadowMap.PrepareShadowRendering(gpuResourcePool, renderContext), handle);

  // The depth surface is the shadow map, so the colour target goes on empty and
  // the viewport follows the borrowed texture rather than the atlas fields.
  assert.equal(borrowed[0][0], "cascadedShadowDepth");
  assert.deepEqual(
    calls.map(call => (Array.isArray(call) ? call[0] : call)),
    [ "PushViewport", "PushRenderTarget__TextureAL", "PushDepthStencilBuffer__TextureAL", "UpdateRenderTargetViewport", "Clear", "SetReadOnlyDepth" ]
  );
  assert.deepEqual(calls[3], [ "UpdateRenderTargetViewport", 4096, 2048 ]);
  // Carbon's depth-only clear (Tr2ShadowMap.cpp:246): flag boolean, value numeric.
  assert.deepEqual(calls[4], [ "Clear", { clearDepth: true, color: 0xffffffff, depth: 1 } ]);
  // The texture is bound, not the pool handle: Carbon's handle converts to its
  // Tr2TextureAL implicitly, and the AL cannot use the handle itself.
  assert.equal(calls[2][1], texture);

  // Eight cells per row: split 8 wraps to x 0 and drops one cell down.
  calls.length = 0;
  shadowMap.BeginShadowRendering(renderContext, 3);
  shadowMap.BeginShadowRendering(renderContext, 8);
  assert.equal(calls[0][1].x, 3 * shadowMap.size);
  assert.equal(calls[0][1].y, 0);
  assert.equal(calls[1][1].x, 0);
  assert.equal(calls[1][1].y, shadowMap.size);

  // Teardown unwinds exactly what the prepare pushed, in reverse.
  calls.length = 0;
  shadowMap.EndShadowRendering(renderContext);
  assert.deepEqual(
    calls.map(call => (Array.isArray(call) ? call[0] : call)),
    [ "SetReadOnlyDepth", "PopRenderTarget", "PopDepthStencilBuffer", "PopViewport" ]
  );
});

test("a pool that cannot supply the depth surface stops the pass", () =>
{
  // Carbon returns an empty texture here and notes it happens on a lost device
  // (Tr2ShadowMap.cpp:232-236). Nothing should be pushed if there is no surface.
  const calls = [];
  const renderContext = {
    GetEffectStateManager: () => ({ PushViewport() { calls.push("push"); } }),
    Clear() { calls.push("clear"); return true; },
    SetReadOnlyDepth() { return true; }
  };
  const gpuResourcePool = { GetTempTexture__WidthHeight: () => ({ IsValid: () => false }) };

  assert.equal(new core.Tr2ShadowMap().PrepareShadowRendering(gpuResourcePool, renderContext).IsValid(), false);
  assert.deepEqual(calls, []);
});

test("DrawToShadowMapResult borrows an R8 target the size of the scene depth", () =>
{
  // Carbon sizes the shadow factor from the DEPTH MAP, not from the atlas
  // (cpp:281) - the factor is screen-space, the atlas is not.
  const context = stubShadowContext();
  const pool = new core.Tr2GpuResourcePool();
  const renderer = new core.Tr2Renderer();
  const shadowMap = new core.Tr2ShadowMap();

  core.Tr2Renderer.prepareDeviceResources(context);
  shadowMap.Setup(512, 4, false);

  const depthMap = poolSurface(pool, "depth", 128, 64);
  const atlas = poolSurface(pool, "atlas", 2048, 2048);

  const result = shadowMap.DrawToShadowMapResult(context, pool, depthMap, atlas, 1, renderer);

  assert.notEqual(result, null);
  assert.equal(result.GetName(), "shadowMapResult");
  assert.equal(result.Get().GetWidth(), 128);
  assert.equal(result.Get().GetHeight(), 64);
});

test("the shadow effect does not keep the atlas or the scene depth bound", () =>
{
  // Carbon clears both immediately after the draw (cpp:290-291), so a later
  // pass cannot inherit them. A texture left bound is a wrong picture rather
  // than a failure.
  const context = stubShadowContext();
  const pool = new core.Tr2GpuResourcePool();
  const renderer = new core.Tr2Renderer();
  const shadowMap = new core.Tr2ShadowMap();

  core.Tr2Renderer.prepareDeviceResources(context);
  shadowMap.Setup(512, 4, false);

  shadowMap.DrawToShadowMapResult(context, pool, poolSurface(pool, "depth", 64, 64), poolSurface(pool, "atlas", 64, 64), 1, renderer);

  // The effect already had a res-path TriTextureParameter of each name from its
  // constructor, and Carbon does NOT replace that - it adds a runtime slot
  // alongside (cpp:2191-2226). So the cleared value lives on the runtime one.
  for (const name of [ "EveSpaceSceneCascadedShadowMap", "DepthMap" ])
  {
    const runtime = shadowMap.cascadeEffect.resources.filter(
      resource => resource.GetParameterName?.() === name && typeof resource.GetTextureProvider === "function"
    );

    assert.equal(runtime.length, 1, `${name} should have exactly one runtime slot`);
    // Carbon's Tr2TextureAL overload keeps the slot's Tr2TextureReference and
    // empties it (Tr2Effect.cpp:2199-2206).
    assert.equal(runtime[0].GetTextureProvider().GetTexture().IsValid(), false, `${name} should be cleared`);
  }
});

test("the push bracket is balanced however the resolve leaves", () =>
{
  // Carbon pops through two ON_BLOCK_EXITs. A leaked push would leave the next
  // pass drawing into the shadow factor.
  const context = stubShadowContext();
  const pool = new core.Tr2GpuResourcePool();
  const renderer = new core.Tr2Renderer();
  const shadowMap = new core.Tr2ShadowMap();

  core.Tr2Renderer.prepareDeviceResources(context);
  shadowMap.Setup(512, 4, false);

  const before = [ context.GetStackSizeRT(), context.GetStackSizeDS() ];

  shadowMap.DrawToShadowMapResult(context, pool, poolSurface(pool, "depth", 64, 64), poolSurface(pool, "atlas", 64, 64), 1, renderer);

  assert.deepEqual([ context.GetStackSizeRT(), context.GetStackSizeDS() ], before);
});
test("debug getters preserve Carbon values", () =>
{
  const shadowMap = new core.Tr2ShadowMap();
  assert.equal(shadowMap.GetShadowSplitCount(), 16);
  assert.equal(shadowMap.GetShadowMapSize(), 2048);
  assert.equal(shadowMap.GetShadowEffect(), shadowMap.cascadeEffect);
  assert.equal(shadowMap.GetDebugSplitValue(), false);
  assert.deepEqual(
    Array.from({ length: 9 }, (_value, index) => shadowMap.GetDebugColors(index)),
    [
      0xffffffff, 0xffff0000, 0xff00ff00, 0xff0000ff, 0xffffff00,
      0xff00ffff, 0x2200ffff, 0xff555555, 0xff888888
    ]
  );
  assert.equal(shadowMap.GetDebugColors(9), undefined);
});

/** A context with the stub backend, which is the device without webgpu or webgl. */
function stubShadowContext()
{
  const al = new alStub.Tr2RenderContextALStub();

  al.CreateDevice({ mode: { width: 256, height: 256 } });

  const context = new core.Tr2RenderContext();

  context.SetRenderContextAL(al);
  // The pool creates on the main-thread context, as Carbon's does (Tr2GpuResourcePool.cpp:127).
  core.Tr2RenderContext_GetMainThreadRenderContext().SetRenderContextAL(al);
  return context;
}

/** A real R8 surface borrowed from a pool. */
function poolSurface(pool, name, width, height)
{
  return pool.GetTempTexture__WidthHeight(name, width, height, consts.PixelFormat.PIXEL_FORMAT_R8_UNORM,
    consts.Tr2GpuUsage.RENDER_TARGET | consts.Tr2GpuUsage.SHADER_RESOURCE).Get();
}

test("resolving every frame does not grow the effect resource list", () =>
{
  // The regression this guards is silent and cumulative. SetParameter updates a
  // RUNTIME texture slot and adds one when it finds none; declaring the slots as
  // res-path parameters instead meant it never found one, so each resolve
  // appended two more resources - unbounded, and invisible until memory.
  const context = stubShadowContext();
  const pool = new core.Tr2GpuResourcePool();
  const renderer = new core.Tr2Renderer();
  const shadowMap = new core.Tr2ShadowMap();

  core.Tr2Renderer.prepareDeviceResources(context);
  shadowMap.Setup(512, 4, false);

  const counts = [];

  for (let frame = 0; frame < 5; frame++)
  {
    shadowMap.DrawToShadowMapResult(context, pool, poolSurface(pool, "depth", 64, 64), poolSurface(pool, "atlas", 64, 64), 1, renderer);
    counts.push(shadowMap.cascadeEffect.resources.length);
  }

  assert.deepEqual(counts, [ 2, 2, 2, 2, 2 ]);
});

/** A shadow caster with the component bookkeeping EveEntity gives a real one. */
function shadowCaster(methods)
{
  const state = new Map();

  return {
    GetComponentIndex: bit => state.get(bit),
    SetComponentState: (bit, index) => state.set(bit, index),
    RemoveComponentState: bit => state.delete(bit),
    ...methods
  };
}

/** A space scene with a camera on a stub context, ready for its shadow pass. */
function shadowScene(shadowQuality)
{
  const context = stubShadowContext();
  const pool = new core.Tr2GpuResourcePool();
  const renderer = new core.Tr2Renderer();
  const scene = new trinity.EveSpaceScene();
  const projection = new trinity.TriProjection();
  const view = mat4.create();
  const frustum = new trinity.TriFrustum();

  core.Tr2Renderer.prepareDeviceResources(context);
  projection.PerspectiveFov(Math.PI / 4, 1, 1, 100000);
  Tr2Renderer.SetProjectionTransform(projection.GetTransform(mat4.create()));
  Tr2Renderer.SetViewTransform(view);
  context.SetTriPoolAllocator({ Allocate: () => ({}), Clear() {} });
  frustum.DeriveFrustum(view, vec3.create(), projection.GetTransform(mat4.create()), { x: 0, y: 0, width: 256, height: 256 });
  scene.StampFrameContext({ frustum });

  scene.cascadedShadowMap = new core.Tr2ShadowMap();
  scene.cascadedShadowMap.Setup(64, 16, false);
  scene.shadowQualitySetting = shadowQuality;

  return { context, pool, renderer, scene };
}

test("EveSpaceScene.RenderShadows draws each cascade's casters with the Shadow technique, then resolves (EveSpaceScene.cpp:608-798)", () =>
{
  const { ShadowQuality } = trinity.EveSpaceSceneRenderDriver;
  const { context, pool, renderer, scene } = shadowScene(ShadowQuality.SHADOW_HIGH);
  const calls = [];
  const drawn = [];
  const depthMap = poolSurface(pool, "depth", 128, 64);

  context.RenderBatches = (batches, technique) => { drawn.push(technique); return true; };

  // A caster in two cascades. Batches are what a real object would commit;
  // here the count stands in for them.
  const caster = shadowCaster({
    IsCastingShadow__ShadowFrustum: (camera, shadowFrustum, reason, radius) =>
    {
      calls.push("IsCastingShadow");
      radius[0] = 20;
      return true;
    },
    GetShadowPerObjectData: () => { calls.push("GetShadowPerObjectData"); return { id: "caster" }; },
    GetShadowBatches: (batches, perObjectData, radius) =>
    {
      calls.push(`GetShadowBatches:${perObjectData.id}:${radius}`);
      if (scene._shadowBatches.indexOf(batches) < 2) batches.GetBatchCount = () => 1;
    }
  });

  scene.componentRegistry.RegisterComponent("ShadowCaster", caster);

  const result = scene.RenderShadows(depthMap, null, pool, null, context, renderer);

  // Every cascade asks the caster (cpp:700-707), then its data and batches.
  assert.equal(calls.filter(call => call === "IsCastingShadow").length, 16);
  assert.equal(calls.filter(call => call === "GetShadowBatches:caster:20").length, 16);
  // Only cascades with batches are drawn, with the Shadow technique (cpp:772).
  assert.deepEqual(drawn, [ "Shadow", "Shadow" ]);
  assert.equal(result.cascadedShadowDepth.IsValid(), true);
  assert.equal(result.cascadedShadowDepth.Get().GetWidth(), 64 * 8, "the atlas is eight cells a row");
  assert.equal(result.shadowMap.IsValid(), true);
  assert.equal(result.shadowMap.Get().GetWidth(), 128, "the factor is screen-space");
  assert.equal(result.pointLightShadowMap.IsValid(), false);

  // Depth clip is back on after the cascades (cpp:748-749).
  assert.equal(context.GetRenderContextAL()._renderStates?.get(consts.RenderState.RS_DEPTH_CLIP_ENABLE) ?? 1, 1);
});

/** A RenderShadows pass of a caster-lit scene with the given sun and extra components; counts caster asks and draws. */
function sunShadowPass(sun, extra = [])
{
  const { ShadowQuality } = trinity.EveSpaceSceneRenderDriver;
  const { context, pool, renderer, scene } = shadowScene(ShadowQuality.SHADOW_HIGH);
  const drawn = [];
  let asked = 0;

  context.RenderBatches = (batches, technique) => { drawn.push(technique); return true; };
  scene.currentSunColor.set(sun);
  scene.componentRegistry.RegisterComponent("ShadowCaster", shadowCaster({
    IsCastingShadow__ShadowFrustum: (camera, shadowFrustum, reason, radius) => { asked++; radius[0] = 20; return true; },
    GetShadowPerObjectData: () => ({}),
    GetShadowBatches: batches => { batches.GetBatchCount = () => 1; }
  }));
  for (const [ type, make ] of extra) scene.componentRegistry.RegisterComponent(type, make());

  const result = scene.RenderShadows(poolSurface(pool, "depth", 128, 64), null, pool, null, context, renderer);
  return { asked, drawn, result };
}

test("EveSpaceScene.RenderShadows skips the cascades for a zero sun with casters only, and keeps them for any sun (our skip; Carbon tests only the counts, cpp:648-664)", () =>
{
  const lit = sunShadowPass([ 0.2, 0, 0, 1 ]);
  assert.equal(lit.asked, 16, "a lit sun asks every cascade");
  assert.equal(lit.drawn.length, 16);
  assert.equal(lit.result.cascadedShadowDepth.IsValid(), true);

  const dark = sunShadowPass([ 0, 0, 0, 1 ]);
  assert.equal(dark.asked, 0, "a zero sun asks no caster");
  assert.deepEqual(dark.drawn, []);
  for (const key of [ "shadowMap", "cascadedShadowDepth", "pointLightShadowMap", "pointLightShadowDepth" ])
  {
    assert.equal(dark.result[key].IsValid(), false, `${key} is the no-caster result's empty handle`);
  }
});

test("EveSpaceScene.RenderShadows keeps the full cascade path for a zero sun with fog or a volumetric, which read the cascades", () =>
{
  const fog = [ "FroxelFogSettings", () => new trinity.EveChildFogVolume() ];
  const cloud = [ "VolumetricRenderable", () => Object.assign(new trinity.EveChildCloud2(), { GetVolumetricShadowBatches() {} }) ];
  for (const extra of [ fog, cloud ])
  {
    const type = extra[0];
    const dark = sunShadowPass([ 0, 0, 0, 1 ], [ extra ]);
    const lit = sunShadowPass([ 0.2, 0, 0, 1 ], [ extra ]);
    assert.equal(dark.asked, 16, `${type}: a zero sun still asks every cascade`);
    assert.deepEqual(dark.drawn, lit.drawn, `${type}: the same cascades are drawn as with a lit sun`);
    assert.equal(dark.result.cascadedShadowDepth.IsValid(), true);
    assert.equal(dark.result.shadowMap.IsValid(), true);
  }
});

test("EveSpaceScene.RenderShadows draws nothing without a cascaded map, at DISABLED, or undisplayed (cpp:2620-2629)", () =>
{
  const { ShadowQuality } = trinity.EveSpaceSceneRenderDriver;

  for (const [ quality, prepare ] of [
    [ ShadowQuality.SHADOW_DISABLED, () => {} ],
    [ ShadowQuality.SHADOW_HIGH, scene => { scene.cascadedShadowMap = null; } ],
    [ ShadowQuality.SHADOW_HIGH, scene => { scene.display = false; } ]
  ])
  {
    const { context, pool, renderer, scene } = shadowScene(quality);
    let asked = false;

    prepare(scene);
    scene.componentRegistry.RegisterComponent("ShadowCaster", shadowCaster({
      IsCastingShadow__ShadowFrustum: () => { asked = true; return true; },
      GetShadowPerObjectData: () => null,
      GetShadowBatches: () => {}
    }));

    const result = scene.RenderShadows(poolSurface(pool, "depth", 64, 64), null, pool, null, context, renderer);

    assert.equal(asked, false);
    assert.equal(result.shadowMap.IsValid(), false);
    assert.equal(result.cascadedShadowDepth.IsValid(), false);
  }
});


test("shadow resolve replaces translated hull constants with planet spheres every frame", () =>
{
  const { context, pool, renderer, scene } = shadowScene(trinity.EveSpaceSceneRenderDriver.ShadowQuality.SHADOW_HIGH);
  const depthMap = poolSurface(pool, "depth", 128, 64);
  // A registered caster keeps the shadow pass active, even when all of its
  // geometry is culled from these splits.
  scene.componentRegistry.RegisterComponent("ShadowCaster", shadowCaster({
    IsCastingShadow__ShadowFrustum: () => false, GetShadowBatches() {}, GetShadowPerObjectData: () => null
  }));
  const inherited = new trinity.Tr2ShaderBuffer();
  // A prior mesh's transposed matrix: its X/Y translations occupy the lanes
  // ShadowDepth reads as planet radii. Test both signs and successive frames.
  const matrix = new Float32Array([1, 0, 0, 2400, 0, 1, 0, -1700, 0, 0, 1, 0, 0, 0, 0, 1]);
  inherited.SetData(matrix);
  inherited.ApplyBuffer(context);
  let bound = null;
  const setConstants = context.SetConstants.bind(context);
  context.SetConstants = (buffer, stage, register, ...args) =>
  {
    if (stage === 1 && register === 4) bound = buffer;
    return setConstants(buffer, stage, register, ...args);
  };
  const captured = [];
  const resolve = scene.cascadedShadowMap.DrawToShadowMapResult.bind(scene.cascadedShadowMap);
  scene.cascadedShadowMap.DrawToShadowMapResult = (...args) =>
  {
    assert.ok(bound, "PS b4 must be explicitly rebound before resolve");
    const bytes = bound.Lock().data;
    captured.push(Array.from(new Float32Array(bytes.buffer, bytes.byteOffset, 8)));
    bound.Unlock(context);
    return resolve(...args);
  };
  scene.RenderShadows(depthMap, null, pool, null, context, renderer);
  assert.deepEqual(captured.at(-1), [0, 0, 0, 0, 0, 0, 0, 0]);

  const planet = (size, centre, radius) => ({
    GetEstimatedPixelDiameter: () => size,
    GetTranslationCurve: () => null,
    GetWorldPosition: out => out.set(centre),
    GetRadius: () => radius
  });
  scene.planets.push(planet(80, [10, 20, 30], 40), planet(160, [-50, 60, 70], 80));
  inherited.ApplyBuffer(context);
  scene.RenderShadows(depthMap, null, pool, null, context, renderer);
  assert.deepEqual(captured.at(-1), [-50, 60, 70, 80, 10, 20, 30, 40]);

  scene.planets.length = 0;
  matrix[3] = -2400;
  matrix[7] = 1700;
  inherited.SetData(matrix);
  inherited.ApplyBuffer(context);
  scene.RenderShadows(depthMap, null, pool, null, context, renderer);
  assert.deepEqual(captured.at(-1), [0, 0, 0, 0, 0, 0, 0, 0], "removing planets clears both old spheres and the intervening mesh transform");
});
