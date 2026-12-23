// Carbon defects from the register sweep that make output look wrong, fixed and marked at the site: CE-460 (sprite
// repeat-mode setter), CE-332 (sprite children from a black load), CE-334 (SH lighting manager swap) and CE-379 (a
// pick's visibility answer). Each test sets up the case where Carbon goes wrong and asserts the fixed output.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../../npm/dist/trinity/index.js";
import { EveEffectRoot2, EveSpaceScene, Tr2Sprite2dContainer, Tr2Sprite2dRenderJob, Tr2Sprite2dTexture } from "../../npm/dist/trinity/index.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";

test("CE-460: SetTextureRepeatMode is the inverse of GetTextureRepeatMode, where Carbon's mode 1 sets FORCEOPAQUE", () =>
{
  const texture = new Tr2Sprite2dTexture();
  for (const mode of [ 0, 1, 2 ])
  {
    texture.SetTextureRepeatMode(mode);
    assert.equal(texture.GetTextureRepeatMode(), mode);
  }
  texture.SetTextureRepeatMode(1);
  assert.equal(texture._settings & 1, 0, "S2D_TS_FORCEOPAQUE stays clear");
});

test("CE-332: children from a black load take the container as parent, where Carbon leaves them none", () =>
{
  const container = new Tr2Sprite2dContainer();
  const child = new Tr2Sprite2dRenderJob();
  // A black load fills the list and sends only BELIST_LOADFINISHED (BlackReader.cpp:494-510).
  container.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, [ child ]);
  assert.equal(child._parent, container);
});

test("CE-334: an SH lighting manager swap moves the background and UI objects' light sources too", () =>
{
  const scene = new EveSpaceScene();
  const calls = [];
  const root = new EveEffectRoot2();
  root.RegisterSecondaryLightSource = manager => calls.push([ "register", manager.id ]);
  root.UnregisterSecondaryLightSource = manager => calls.push([ "unregister", manager.id ]);
  scene.backgroundObjects.push(root);
  const first = { id: "first" }, second = { id: "second" };

  scene.SetShLightingManager(first);
  scene.SetShLightingManager(second);

  assert.deepEqual(calls, [ [ "register", "first" ], [ "unregister", "first" ], [ "register", "second" ] ]);
});

test("CE-379: after a pick each pickable object is culled again with the restored frustum", () =>
{
  const scene = new EveSpaceScene();
  // The context keeps one frustum and copies into it (EveUpdateContext.SetFrustum), so a marked value tells them apart.
  const seen = [];
  const root = new EveEffectRoot2();
  root.IsPickable = () => true;
  root.UpdateVisibility = updateContext => seen.push(updateContext.GetFrustum().halfWidthProjection);
  root.GetRenderables__Impostors = () => {};
  scene.objects.push(root);
  scene.updateContext.GetFrustum().halfWidthProjection = 123;

  scene.GetPickingObjectsToRender(null);

  assert.equal(seen.length, 2, "the pick's cull, then Carbon's missing one with the restored frustum");
  assert.notEqual(seen[0], 123, "the pick culls with its one-pixel frustum");
  assert.equal(seen[1], 123, "the object is culled again with the restored frustum");
});
