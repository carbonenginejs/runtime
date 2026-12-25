// CjsSpaceInterior holds effect children as EveSpaceObject2 does: an effect child takes the interior as its owner and
// joins and leaves its registry with the list (EveSpaceObject2.cpp:318-366), through the IEveEffectChildrenOwner doors
// an effect's actions call (:3386-3431); it takes the update params the interior hands its cells, naming the interior
// the space object parent, so a mesh in it is placed in the interior's space (:582-601, :706-725); and the interior
// hands it its visibility pass (:1694-1697), takes its renderables (:1563-1569), passes the quad renderer doors on
// (:2225-2273) and counts its sphere in its box.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior } from "../../../npm/dist/character/index.js";
import { EveChildContainer, EveChildMesh, EveSpaceScene } from "../../../npm/dist/trinity/index.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";

/**
 * An interior placed at x 10 and an effect named "dust" holding one child mesh, not yet added.
 * @returns {{ interior: CjsSpaceInterior, effect: EveChildContainer, mesh: EveChildMesh }}
 */
function Interior()
{
  const interior = new CjsSpaceInterior(), effect = new EveChildContainer(), mesh = new EveChildMesh();
  interior.translation.set([ 10, 0, 0 ]);
  effect.name = "dust";
  effect.objects.Append(mesh);
  return { interior, effect, mesh };
}

test("an effect child added through the owner door takes the interior as its owner and its update params, and joins and leaves its registry", () =>
{
  const scene = new EveSpaceScene();
  const { interior, effect, mesh } = Interior();
  scene.objects.Append(interior);

  interior.AddToEffectChildrenList(effect);
  assert.equal(interior.effectChildren[0], effect);
  assert.equal(effect.GetOwner(), interior, "the interior owns it");
  assert.equal(effect.IsInRegistry(), true, "it joins the interior's registry");
  assert.equal(interior.GetEffectChildByName("dust"), effect);
  assert.equal(interior.GetEffectChildByName("snow"), null);

  interior.UpdateSyncronous(scene.updateContext);
  interior.UpdateAsyncronous(scene.updateContext);
  assert.equal(mesh.worldTransform[12], 10, "its mesh is placed in the interior's space");

  interior.RemoveFromEffectChildrenList(effect);
  assert.equal(interior.effectChildren.length, 0);
  assert.equal(effect.IsInRegistry(), false, "it leaves the registry");
  assert.equal(effect.GetOwner(), null, "and its owner");
});

test("an effect child the interior holds before it joins a scene registers with it, and takes it as owner at Initialize", () =>
{
  const scene = new EveSpaceScene();
  const { interior, effect } = Interior();
  interior.effectChildren.Append(effect);
  effect.SetOwner(null);
  interior.Initialize();
  assert.equal(effect.GetOwner(), interior, "Initialize gives it its owner, as a load fills the list without the insert");

  scene.objects.Append(interior);
  assert.equal(effect.IsInRegistry(), true, "it registers when the interior does");
});

test("the interior hands its effect children its visibility pass, takes their renderables, passes the quad renderer doors on and counts their spheres in its box", t =>
{
  const scene = new EveSpaceScene();
  const interior = new CjsSpaceInterior(), effect = new EveChildContainer();
  interior.AddToEffectChildrenList(effect);
  const marker = {};
  const visibility = t.mock.method(effect, "UpdateVisibility", () => true);
  t.mock.method(effect, "GetRenderables", out => { out.push(marker); });
  const register = t.mock.method(effect, "RegisterWithQuadRenderer", () => {});
  const quads = t.mock.method(effect, "AddQuadsToQuadRenderer", () => {});
  t.mock.method(effect, "GetBoundingSphere", sphere => { sphere.set([ 5, 0, 0, 1 ]); return true; });

  interior.UpdateSyncronous(scene.updateContext);
  interior.UpdateVisibility(scene.updateContext, null);
  assert.equal(visibility.mock.callCount(), 1, "its visibility pass");
  assert.equal(visibility.mock.calls[0].arguments[1], interior._lastUpdateMatrix, "under the interior's world transform");
  assert.deepEqual(interior.GetRenderables__Impostors([], null), [ marker ], "its renderables");

  const quadRenderer = {}, frustum = {};
  interior.RegisterWithQuadRenderer(quadRenderer);
  interior.AddQuadsToQuadRenderer(frustum, quadRenderer);
  assert.equal(register.mock.calls[0].arguments[0], quadRenderer);
  assert.deepEqual(quads.mock.calls[0].arguments, [ frustum, quadRenderer ]);

  const min = vec3.create(), max = vec3.create();
  assert.equal(interior.GetLocalBoundingBox(min, max), true);
  assert.deepEqual([ Array.from(min), Array.from(max) ], [ [ 4, -1, -1 ], [ 6, 1, 1 ] ], "its sphere is in the box");
});
