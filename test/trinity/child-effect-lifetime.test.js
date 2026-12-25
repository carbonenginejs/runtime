import { Tr2DeviceResource } from "../../npm/dist/trinity/index.js";
import test from "node:test";
import assert from "node:assert/strict";
import { blue } from "../../npm/dist/blue/index.js";
import { Tr2ActionChildEffect, EveChildContainer, EveChildBehaviorSystem, EveChildParticleSystem, EveShip2, Tr2ParticleSystem, Tr2InstancedMesh, TriDevice, trinity } from "../../npm/dist/trinity/index.js";

await blue.desMan.Initialize(blue);

/** A fresh loaded child with the same particle-to-mesh ownership as an ad. */
function particleChild(onDestroy)
{
  const child = new EveChildParticleSystem();
  const system = new Tr2ParticleSystem();
  system._vertexBuffer = { Destroy: onDestroy };
  child.particleSystems.push(system);
  child.mesh = new Tr2InstancedMesh();
  child.mesh.instanceGeometryResource = system;
  return child;
}

test("child-effect cycles return particle and mesh registrations and buffers to baseline", async t =>
{
  const baseline = TriDevice.GetResourcesRegistered().length;
  let live = 0;
  t.mock.method(blue.resMan, "LoadObject", async () => { live++; return particleChild(() => live--); });
  const owner = new EveChildContainer(), action = new Tr2ActionChildEffect();
  const controller = { GetOwner: () => owner };
  action.path = "res:/synthetic-ad.black";
  for (let i = 0; i < 100; i++)
  {
    action.Start(controller);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(live, 1);
    action.Stop(controller);
    assert.equal(owner.objects.length, 0);
    assert.equal(live, 0);
    assert.equal(TriDevice.GetResourcesRegistered().length, baseline);
  }
});

test("a child arriving after Stop releases the cancelled graph", async t =>
{
  const baseline = TriDevice.GetResourcesRegistered().length;
  let resolveLoad, destroyed = 0;
  t.mock.method(blue.resMan, "LoadObject", () => new Promise(resolve => { resolveLoad = resolve; }));
  const owner = new EveChildContainer(), action = new Tr2ActionChildEffect();
  const controller = { GetOwner: () => owner };
  action.path = "res:/synthetic-ad.black";
  action.Start(controller);
  action.Stop(controller);
  const child = particleChild(() => destroyed++);
  resolveLoad(child);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(child.IsDestructed(), true);
  blue.desMan.ProcessAllPendingDeletes();
  assert.equal(destroyed, 1, "what the child held was queued when it ended");
  assert.equal(owner.objects.length, 0);
  assert.equal(TriDevice.GetResourcesRegistered().length, baseline);
});

test("a retained sibling keeps its shared particle provider alive", async t =>
{
  let destroyed = 0;
  const child = particleChild(() => destroyed++), sibling = new EveChildParticleSystem();
  sibling.particleSystems.push(child.particleSystems[0]);
  t.mock.method(blue.resMan, "LoadObject", async () => child);
  const owner = new EveChildContainer(), action = new Tr2ActionChildEffect();
  const controller = { GetOwner: () => owner };
  owner.objects.push(sibling);
  action.path = "res:/synthetic-ad.black";
  action.Start(controller);
  await new Promise(resolve => setImmediate(resolve));
  action.Stop(controller);
  assert.equal(destroyed, 0);
  assert.equal(sibling.particleSystems[0].IsDestructed(), false, "not destructed");
  sibling.particleSystems[0].Destruct();
  assert.equal(destroyed, 1);
});

/** A particle system counting the destruction of its vertex buffer. */
function countedSystem(counter)
{
  const system = new Tr2ParticleSystem();
  system._vertexBuffer = { Destroy: () => counter.destroyed++ };
  return system;
}

// The action removes the child and ends it (Tr2ActionChildEffect.cpp:184-196 drops its last holder); what the child held
// goes with it unless another object still holds it, which a claims walk finds.
test("a child an action removes from the ship's effectChildren ends at once; a system its sibling shares stays until checked", async t =>
{
  const shared = { destroyed: 0 }, own = { destroyed: 0 };
  const sharedSystem = countedSystem(shared);
  const child = new EveChildParticleSystem();
  child.particleSystems.push(sharedSystem, countedSystem(own));
  const sibling = new EveChildParticleSystem();
  sibling.particleSystems.push(sharedSystem);
  const ship = new EveShip2();
  ship.effectChildren.Append(sibling);
  t.mock.method(blue.resMan, "LoadObject", async () => child);
  const action = new Tr2ActionChildEffect();
  const controller = { GetOwner: () => ship };
  action.path = "res:/synthetic-ad.black";
  action.Start(controller);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ship.effectChildren.includes(child), true);
  action.Stop(controller);
  assert.equal(ship.effectChildren.includes(child), false);
  assert.equal(child.IsDestructed(), true, "the child ends at once");
  assert.equal(own.destroyed, 1, "the child's own system ends once");
  assert.equal(shared.destroyed, 0, "the shared system is the sibling's too");
  assert.equal(sharedSystem.IsPendingDestruct(), true, "so a claims walk decides");
});

test("a particle system the child reaches only through its animation owner is left to that owner", async t =>
{
  const held = { destroyed: 0 }, own = { destroyed: 0 };
  const heldSystem = countedSystem(held);
  const holder = new EveChildParticleSystem();
  holder.particleSystems.push(heldSystem);
  const animationOwner = new EveShip2();
  animationOwner.effectChildren.Append(holder);
  const ownHolder = new EveChildParticleSystem();
  ownHolder.particleSystems.push(countedSystem(own));
  const child = new EveChildContainer();
  child.objects.push(ownHolder);
  // animationOwner is a notOwned row: the walk does not follow it. The owner ship does not hold the animation owner
  // either, so its system is neither destroyed nor retained.
  child.animationOwner = animationOwner;
  t.mock.method(blue.resMan, "LoadObject", async () => child);
  const ship = new EveShip2(), action = new Tr2ActionChildEffect();
  const controller = { GetOwner: () => ship };
  action.path = "res:/synthetic-ad.black";
  action.Start(controller);
  await new Promise(resolve => setImmediate(resolve));
  action.Stop(controller);
  assert.equal(own.destroyed, 1, "the child's own system is released");
  assert.equal(held.destroyed, 0, "the animation owner's system is left alone");
  assert.equal(heldSystem.IsDestructed(), false);
});

test("100 recurring behavior ads release both instance buffers of both systems", async t =>
{
  const baseline = TriDevice.GetResourcesRegistered().length;
  let live = 0;
  t.mock.method(blue.resMan, "LoadObject", async () =>
  {
    const child = new EveChildContainer();
    for (let i = 0; i < 2; i++)
    {
      const system = new EveChildBehaviorSystem();
      system._shipInstanceBuffer = { Destroy: () => live-- };
      system._boosterInstanceBuffer = { Destroy: () => live-- };
      live += 2;
      child.objects.push(system);
    }
    return child;
  });
  const owner = new EveChildContainer(), action = new Tr2ActionChildEffect();
  const controller = { GetOwner: () => owner };
  action.path = "res:/synthetic-behavior-ad.black";
  for (let i = 0; i < 100; i++)
  {
    action.Start(controller);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(live, 4);
    action.Stop(controller);
    assert.equal(live, 0);
    assert.equal(TriDevice.GetResourcesRegistered().length, baseline);
  }
});
