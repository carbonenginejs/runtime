import assert from "node:assert/strict";
import { BlueResMan, NotifyModified, blue } from "../../npm/dist/blue/index.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/TriGeometryRes.js";
import test from "node:test";
import { Tr2Mesh, Tr2InstancedMesh, Tr2Sprite2dLayer, Tr2Sprite2dContainer, Tr2Sprite2dDisplayList, Tr2GpuResourcePool, Tr2LightManager, TriDevice, EveChildLineSet, EveCurveLineSet, EveSpherePin, Tr2ImpostorManager } from "../../npm/dist/trinity/index.js";

for (const Type of [Tr2GpuResourcePool, Tr2LightManager])
{
  test(`${Type.name}: unexposed composition dispatches device teardown`, () =>
  {
    const owner = new Type();
    TriDevice.RegisterResource(owner);
    assert.ok(TriDevice.GetResourcesRegistered().includes(owner));
    owner.Destruct();
    owner.Destruct();
    assert.equal(TriDevice.GetResourcesRegistered().includes(owner), false);
  });
}

test("child line set releases a shared line set without destructing it, and ends what it holds by value", t =>
{
  const shared = new EveCurveLineSet(), owner = new EveChildLineSet(), other = new EveChildLineSet();
  owner.lineSet = shared;
  owner.Initialize();
  other.lineSet = shared;
  other.Initialize();
  const sharedDestruct = t.mock.method(shared, "Destruct");
  const bufferDestroy = t.mock.method(owner._vertexBuffer, "Destroy");
  assert.equal(owner.Destruct(), true);
  assert.equal(owner.Destruct(), false);
  assert.equal(sharedDestruct.mock.callCount(), 0);
  assert.equal(CjsGraph.isDestructed(shared), false);
  assert.equal(owner.lineSet, null);
  assert.equal(owner.mesh, null);
  assert.equal(bufferDestroy.mock.callCount(), 1);
  // The second child still holds the set, and it still answers.
  assert.equal(other.lineSet, shared);
  other.additiveBatches = true;
  NotifyModified(other, ["additiveBatches"]);
  assert.equal(shared.additive, true);
  other.Destruct();
  assert.equal(CjsGraph.isDestructed(shared), false);
  shared.Destruct();
});

test("child line set releases its default on Destruct, and a replaced default at the assignment", t =>
{
  const owner = new EveChildLineSet(), created = owner.lineSet;
  assert.ok(created, "Initialize creates one when none is held");
  const replacement = new EveCurveLineSet();
  owner.lineSet = replacement;
  owner.Initialize();
  assert.equal(owner.lineSet, replacement, "Initialize keeps a held line set");
  assert.equal(Object.values(owner).includes(created), false, "nothing on the owner still reaches the old default");
  assert.equal(CjsGraph.isDestructed(created), false);

  const replacementDestruct = t.mock.method(replacement, "Destruct");
  owner.Destruct();
  assert.equal(replacementDestruct.mock.callCount(), 0);
  assert.equal(owner.lineSet, null);
  replacement.Destruct();
  created.Destruct();
});

test("sphere pin releases a shared pin effect, leaves the other pin good and ends its index buffer", t =>
{
  const first = new EveSpherePin(), second = new EveSpherePin(), shared = first.pinEffect, pick = first.pickEffect;
  second.pinEffect = shared;
  const destructs = [shared, pick].map(effect => t.mock.method(effect, "Destruct"));
  const indexDestroy = t.mock.method(first._indexBuffer, "Destroy");
  first.Destruct();
  first.Destruct();
  for (const counter of destructs) assert.equal(counter.mock.callCount(), 0);
  assert.equal(CjsGraph.isDestructed(shared), false);
  assert.equal(first.pinEffect, null);
  assert.equal(first.pickEffect, null);
  assert.equal(first._geometryResource, null);
  assert.equal(indexDestroy.mock.callCount(), 1);
  assert.equal(second.pinEffect, shared);
  second.Destruct();
  assert.equal(CjsGraph.isDestructed(shared), false);
});

test("impostor manager unregisters its quad key, destroys its targets and releases its effect", t =>
{
  const manager = new Tr2ImpostorManager(), effect = manager.effect, quad = manager._quadRenderer;
  assert.ok(TriDevice.GetResourcesRegistered().includes(manager));
  const destroys = [manager.atlas, manager._itemRt, manager._ds].map(target => t.mock.method(target, "Destroy"));
  const effectDestruct = t.mock.method(effect, "Destruct");
  manager.Destruct();
  manager.Destruct();
  assert.equal(quad.GetEffectRecords().has(manager._effectKey), false);
  for (const counter of destroys) assert.equal(counter.mock.callCount(), 1);
  assert.equal(effectDestruct.mock.callCount(), 0);
  assert.equal(CjsGraph.isDestructed(effect), false);
  assert.equal(manager.effect, null);
  assert.equal(manager.atlas, null);
  assert.equal(TriDevice.GetResourcesRegistered().includes(manager), false);
});

test("a released, registered line set is unregistered and its storage freed by the idle sweep", t =>
{
  const resources = TriDevice._resourcesRegistered, generations = TriDevice._registeredGenerations, activeTime = TriDevice.activeTime;
  TriDevice._resourcesRegistered = [];
  TriDevice._registeredGenerations = [];
  TriDevice.activeTime = 1000 * 10000000;
  t.after(() => { TriDevice._resourcesRegistered = resources; TriDevice._registeredGenerations = generations; TriDevice.activeTime = activeTime; });

  const owner = new EveChildLineSet(), released = owner.lineSet;
  TriDevice.RegisterResource(released);
  const release = t.mock.method(released, "ReleaseResources");
  owner.Destruct();
  assert.ok(TriDevice.GetResourcesRegistered().includes(released), "released, not destructed");

  TriDevice.activeTime += (TriDevice.resourceIdleRule + 1) * 10000000;
  TriDevice.CollectResources();
  assert.equal(TriDevice.GetResourcesRegistered().includes(released), false);
  assert.equal(release.mock.callCount(), 1);
  assert.equal(CjsGraph.isDestructed(released), false);
  released.Destruct();
});

test("a released effect's resource link expires and its bindings clear", () =>
{
  const pin = new EveSpherePin(), effect = pin.pinEffect, resource = { IsPrepared: () => false };
  const previous = blue.resMan, manager = new BlueResMan();
  blue.resMan = manager;
  try
  {
    manager.activityTime = 1000;
    effect.effectResource = resource;
    manager.notify.Add(effect, resource, effect, "effectResource");
    pin.Destruct();
    assert.equal(effect.effectResource, resource, "release leaves the effect's own resource alone");

    manager.notify.Update(1000 + (manager.GetLinkExpirySeconds() + 1) * 1000);
    assert.equal(effect.effectResource, null);
    assert.deepEqual(manager.notify.GetByOwner(effect), []);
  }
  finally { blue.resMan = previous; }
});


test("sprite layer runs layer, cached display and parent-detachment cleanup in order", t =>
{
  const layer = new Tr2Sprite2dLayer(), background = new Tr2Sprite2dContainer(), child = new Tr2Sprite2dContainer();
  layer.background.Append(background);
  layer.children.Append(child);
  const display = new Tr2Sprite2dDisplayList(layer), events = [];
  layer._cachedDisplayList = display;
  t.mock.method(layer, "_FreeRenderTarget", () => events.push("layer"));
  const destroy = display.Destruct;
  t.mock.method(display, "Destruct", function() { events.push("display"); destroy.call(this); });
  for (const [name, object] of [["background", background], ["child", child]])
  {
    const setParent = object.SetParent;
    t.mock.method(object, "SetParent", function(parent) { events.push(name); setParent.call(this, parent); });
  }
  layer.Destruct();
  assert.deepEqual(events, ["layer", "display", "background", "child"]);
  assert.equal(layer._cachedDisplayList, null);
  assert.equal(background._parent, null);
  assert.equal(child._parent, null);
  assert.equal(layer.background.length, 1, "does not introduce generic list clearing");
  assert.equal(layer.children.length, 1);
  events.length = 0;
  assert.equal(layer.Destruct(), false);
  assert.deepEqual(events, [], "a second Destruct repeats nothing");
});


for (const Type of [Tr2Mesh, Tr2InstancedMesh])
{
  test(`${Type.name}: teardown invalidates a still-pending geometry fence`, async t =>
  {
    const previous = blue.resMan, manager = new BlueResMan();
    blue.resMan = manager;
    const owner = new Type(), geometry = new TriGeometryRes();
    let complete;
    const ready = new Promise(resolve => { complete = resolve; });
    t.mock.method(manager, "GetResource", () => geometry);
    t.mock.method(manager, "Ready", () => ready);
    t.mock.method(blue.paths, "FileExistsLocally", () => true);
    try
    {
      owner.geometryResPath = "res:/fixture/pending.gr2";
      owner.InitializeGeometryResource();
      const generation = owner._loadFenceGeneration;
      assert.equal(owner._loadFenceResource, geometry);
      owner.Destruct();
      assert.ok(owner._loadFenceGeneration > generation);
      assert.equal(owner._destroyed, true);
      complete(geometry);
      await ready;
      await Promise.resolve();
      assert.equal(owner.geometry, null);
      assert.equal(owner.lowResGeometry, null);
      assert.equal(owner._loadFenceResource, null);
      assert.equal(owner.isLoading, false);
      assert.deepEqual(manager.notify.GetByOwner(owner), []);
    }
    finally { blue.resMan = previous; }
  });
}
