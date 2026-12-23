import assert from "node:assert/strict";
import test from "node:test";

import { EveSpaceScene, EveEffectRoot2, EvePlanet, Tr2RenderBatch, Tr2TranslationAdapter, TriTextureRes } from "../../npm/dist/trinity/index.js";
import { blue } from "../../npm/dist/blue/index.js";

test("space-scene teardown clears owned batches, publications and component registry without retiring content", () =>
{
  const scene = new EveSpaceScene(), peer = new EveSpaceScene();
  const child = new EveEffectRoot2(), peerChild = new EveEffectRoot2();
  scene.objects.Append(child);
  peer.objects.Append(peerChild);
  const registry = scene.componentRegistry, peerRegistry = peer.componentRegistry;
  assert.ok(registry.registeredEntities.includes(child));
  const accumulators = [scene._pickingBatches, ...scene._secondaryBatches.values(),
    scene._secondaryAdditiveBatches, ...scene._shadowBatches];
  for (const accumulator of accumulators)
  {
    accumulator.batches.push(new Tr2RenderBatch());
    accumulator.gdprBatches.push(new Tr2RenderBatch());
  }
  peer._pickingBatches.batches.push(new Tr2RenderBatch());
  const handles = [scene._envMap1Handle, scene._envMap2Handle, scene._reflectionMapHandle, scene._reflectionMaskMapHandle];
  const resource = new TriTextureRes();
  for (const handle of handles) handle.SetValue(resource);
  scene.Destruct();
  scene.Destruct();
  for (const accumulator of accumulators)
  {
    assert.equal(accumulator.batches.length, 0);
    assert.equal(accumulator.gdprBatches.length, 0);
  }
  for (const handle of handles) assert.equal(handle.GetValue(), null);
  assert.equal(registry.registeredEntities.length, 0);
  assert.equal(scene.componentRegistry, null);
  // scene.objects holds boundaries: its objects end with the scene.
  assert.equal(scene.objects, null);
  assert.equal(child.IsDestructed(), true);
  assert.ok(peerRegistry.registeredEntities.includes(peerChild));
  assert.equal(peer._pickingBatches.batches.length, 1);
  peer.Destruct();
});

test("retained space-scene lists stop notifying their retired owner", t =>
{
  const scene = new EveSpaceScene();
  const lists = [scene.backgroundObjects, scene.planets, scene.objects, scene.uiObjects];
  const notifications = t.mock.method(scene, "OnListModified", () => {});
  for (const list of lists) list.ReplaceItems([]);
  assert.equal(notifications.mock.callCount(), lists.length);
  scene.Destruct();
  scene.Destruct();
  for (const list of lists)
  {
    const info = {};
    list.GetInfo(info);
    assert.equal(info.notify, null);
    list.ReplaceItems([]);
  }
  assert.equal(notifications.mock.callCount(), lists.length);
});

test("removing the star planet ends its ball with it, and the scene reads the ended sunBall as none", t =>
{
  const scene = new EveSpaceScene(), planet = new EvePlanet(), ball = new Tr2TranslationAdapter();
  planet.translationCurve = ball;
  assert.equal(scene.planets.Append(planet), true);
  scene.sunBall = ball;
  const update = t.mock.method(ball, "Update__Ticks"), value = t.mock.method(ball, "GetValueAt__Ticks");

  // planets is a boundary member: the removed planet ends at once, its ball with it; sunBall only points at the ball.
  assert.equal(blue.desMan.DestructItem({ parent: scene, member: "planets", item: planet }), true);
  assert.equal(planet.IsDestructed(), true);
  assert.equal(ball.IsDestructed(), true);
  assert.equal(scene.sunBall, ball);

  const sunDirection = Array.from(scene.sunDirection);
  scene.Update(0, 1);
  scene.SetupPlanetsAsShadowCaster__Planets([ new Float32Array(4), new Float32Array(4) ], 2);
  assert.equal(update.mock.callCount(), 0, "the update reads no ended ball");
  assert.equal(value.mock.callCount(), 0, "the shadow pass reads no ended ball");
  assert.deepEqual(Array.from(scene.sunDirection), sunDirection);
  scene.Destruct();
});
