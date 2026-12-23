// Carbon throttles curve and overlay-effect updates by LOD (EveLODHelper::ShouldUpdate):
// EveSpaceObject2 overlays on m_lodLevelWithChildren (EveSpaceObject2.cpp:562), EveChildMesh overlays (EveChildMesh.cpp:1130-1141) and EveStretch curves (EveStretch.cpp:151-171).
import test from "node:test";
import assert from "node:assert/strict";
import { EveChildMesh, EveMeshOverlayEffect, EveSpaceObject2, EveSpaceScene, EveStretch, EveUpdateContext, Tr2Lod, Tr2Mesh, Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/index.js";

const SECOND = 10_000_000;

function contextAt(seconds)
{
  const context = new EveUpdateContext();
  context.SetTime(seconds * SECOND);
  return context;
}

test("a space object throttles its overlay effects by the LOD with its children, not its own LOD", t =>
{
  const object = new EveSpaceObject2(), overlay = new EveMeshOverlayEffect(), times = [];
  t.mock.method(overlay, "Update", (time) => times.push(time));
  object.overlayEffects.push(overlay);
  object.lodLevel = Tr2Lod.TR2_LOD_HIGH;
  object._lodLevelWithChildren = Tr2Lod.TR2_LOD_LOW;

  object.UpdateSyncronous(contextAt(5));
  object.UpdateSyncronous(contextAt(5.5));
  assert.deepEqual(times, [ 5 * SECOND ]);
  object.UpdateSyncronous(contextAt(6.5));
  assert.deepEqual(times, [ 5 * SECOND, 6.5 * SECOND ]);
});

test("a child mesh updates its overlay effects at the rate of the LOD its parent gave UpdateVisibility", t =>
{
  const child = new EveChildMesh(), overlay = new EveMeshOverlayEffect(), times = [];
  t.mock.method(overlay, "Update", (time) => times.push(time));
  child.overlayEffects.push(overlay);

  child._overlayUpdateLod = Tr2Lod.TR2_LOD_LOW;
  child.UpdateSyncronous(contextAt(5), { spaceObjectParent: null });
  child.UpdateSyncronous(contextAt(5.5), { spaceObjectParent: null });
  assert.deepEqual(times, [ 5 * SECOND ], "low detail waits a second");
  child.UpdateSyncronous(contextAt(6.5), { spaceObjectParent: null });
  assert.deepEqual(times, [ 5 * SECOND, 6.5 * SECOND ]);

  child._overlayUpdateLod = Tr2Lod.TR2_LOD_HIGH;
  child.UpdateSyncronous(contextAt(6.6), { spaceObjectParent: null });
  assert.equal(times.length, 3, "high detail updates every frame");
});

test("a child mesh reports its texture screen size after the LOD factor, as the hull does (fixes CE-17)", t =>
{
  const child = new EveChildMesh(), reported = [];
  child.mesh = new Tr2Mesh();
  t.mock.method(child.mesh, "UseWithScreenSize", (size) => reported.push(size));
  child._hasUpdated = true;

  const frustum = { GetPixelSizeAccross: () => 100, IsBoxVisible__BoundsMinMax: () => true };
  const context = { GetFrustum: () => frustum, GetInvLodFactor: () => 0.5 };
  child.UpdateVisibility(context, null, Tr2Lod.TR2_LOD_HIGH);

  assert.deepEqual(reported, [ 50 ]);
  assert.equal(child.currentScreenSize, 50);
});

test("EveStretch.UpdateCurves updates its curves at the rate of its LOD unless useCurveLod is off", () =>
{
  const stretch = new EveStretch();
  let updates = 0;
  stretch.moveCompletion = { Update: () => updates++ };

  stretch.lodLevel = Tr2Lod.TR2_LOD_LOW;
  stretch.UpdateCurves(contextAt(5));
  stretch.UpdateCurves(contextAt(5.5));
  assert.equal(updates, 1, "low detail waits a second");
  stretch.UpdateCurves(contextAt(6.5));
  assert.equal(updates, 2);

  stretch.useCurveLod = false;
  stretch.UpdateCurves(contextAt(6.6));
  assert.equal(updates, 3, "without curve LOD every call updates");
});

test("the background pass visits and collects the background objects and the warp tunnel (EveSpaceScene.cpp:2038-2108)", t =>
{
  const scene = new EveSpaceScene();
  const calls = [];
  // Real space objects: IEveSpaceObject2's GetRenderables is GetRenderables__Impostors here, and t.mock.method throws
  // for a method the class lacks, so a call by any other name fails.
  const space = name =>
  {
    const object = new EveSpaceObject2();
    t.mock.method(object, "UpdateVisibility", () => calls.push(`${name}.UpdateVisibility`));
    t.mock.method(object, "GetRenderables__Impostors", (out, impostors) => calls.push(`${name}.GetRenderables ${impostors}`));
    return object;
  };
  scene.backgroundObjects.push(space("background"));
  scene.warpTunnel = space("warpTunnel");

  const context = Tr2RenderContext_GetMainThreadRenderContext();
  scene.RenderBackgroundPassObjects(null, null, context, EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_COLOR);
  assert.deepEqual(calls, [
    "background.UpdateVisibility", "background.GetRenderables null",
    "warpTunnel.UpdateVisibility", "warpTunnel.GetRenderables null"
  ]);
});
