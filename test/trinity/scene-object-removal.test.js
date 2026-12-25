import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { EveEffectRoot2, EveMeshOverlayEffect, EveShip2, EveSpaceScene, Tr2Sprite2d, Tr2Sprite2dScene, TriCurveSet } from "../../npm/dist/trinity/index.js";

await blue.desMan.Initialize(blue);

// An object taken out of a scene is alive and its holder's, as one never put in (BlueListUtil.h:648-658 gives up the
// list's own hold only); it can go into another scene. What a holder still has when it ends, ends with it.

for (const Type of [ EveShip2, EveEffectRoot2 ])
test(`an ${Type.name} taken out of a scene stays whole and goes into another`, t =>
{
  const from = new EveSpaceScene(), to = new EveSpaceScene(), object = new Type();
  t.after(() =>
  {
    from.Destruct();
    to.Destruct();
  });
  from.objects.Append(object);
  from.objects.Remove(0);
  blue.desMan.ProcessAllPendingDeletes();

  assert.equal(object.IsDestructed(), false);
  assert.equal(object.IsPendingDestruct(), false);
  assert.equal(to.objects.Append(object), true);
  assert.equal(object.effectChildren.length, 0);
});

test("a scene that ends takes the objects still in it, not the one taken out first", () =>
{
  const scene = new EveSpaceScene(), kept = new EveShip2(), left = new EveShip2();
  scene.objects.Append(kept);
  scene.objects.Append(left);
  scene.objects.Remove(0);

  scene.Destruct();
  assert.equal(kept.IsDestructed(), false);
  assert.equal(left.IsDestructed(), true);
  kept.Destruct();
});

test("a sprite scene that ends takes its children, background and curve sets", () =>
{
  const scene = new Tr2Sprite2dScene(), child = new Tr2Sprite2d(), background = new Tr2Sprite2d(), curveSet = new TriCurveSet();
  scene.children.Append(child);
  scene.background.Append(background);
  scene.curveSets.Append(curveSet);

  scene.Destruct();
  assert.equal(child.IsDestructed(), true);
  assert.equal(background.IsDestructed(), true);
  assert.equal(curveSet.IsDestructed(), true);
});

test("an overlay taken off a ship stays alive, and DestructItem ends it", t =>
{
  t.after(() => blue.desMan.ProcessAllPendingDeletes());
  const ship = new EveShip2(), overlay = new EveMeshOverlayEffect();
  ship.AddOverlayEffect(overlay);
  ship.RemoveOverlayEffect(overlay);
  assert.equal(overlay.IsPendingDestruct(), false);

  ship.AddOverlayEffect(overlay);
  assert.equal(ship.overlayEffects.DestructItem(overlay), true);
  assert.equal(overlay.IsPendingDestruct(), true);
  ship.Destruct();
});
