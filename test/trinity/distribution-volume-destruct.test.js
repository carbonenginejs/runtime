import assert from "node:assert/strict";
import test from "node:test";
import { EveDistributionPlacementGeneratorVolume, EveSphereVolume } from "../../npm/dist/trinity/index.js";
import { blue } from "../../npm/dist/blue/index.js";

for (const hydrated of [false, true])
{
  test(`volume-generator teardown removes ${hydrated ? "hydrated" : "live-set"} subscription while its peer survives`, () =>
  {
    const volume = new EveSphereVolume();
    const owner = new EveDistributionPlacementGeneratorVolume(), peer = new EveDistributionPlacementGeneratorVolume();
    if (hydrated)
    {
      owner._volume = volume;
      owner.Initialize();
    }
    else owner.SetVolume(volume);
    peer.SetVolume(volume);
    assert.equal(volume._callbacks.size, 2);
    owner._isRequestingRegeneration = peer._isRequestingRegeneration = false;
    blue.desMan.FinalDelete(owner);
    blue.desMan.FinalDelete(owner);
    assert.equal(volume._callbacks.size, 1);
    volume.OnModified("radius");
    assert.equal(owner.IsRequestingRegeneration(), false);
    assert.equal(peer.IsRequestingRegeneration(), true);
    assert.equal(owner.GetVolume(), null, "member release lets go of the volume");
    blue.desMan.FinalDelete(peer);
    assert.equal(volume._callbacks.size, 0);
  });
}

test("Initialize after SetVolume holds one subscription, which teardown removes (CE-477 fixed)", () =>
{
  const volume = new EveSphereVolume(), generator = new EveDistributionPlacementGeneratorVolume();
  generator.SetVolume(volume);
  generator.Initialize();
  assert.equal(volume._callbacks.size, 1);
  blue.desMan.FinalDelete(generator);
  blue.desMan.FinalDelete(generator);
  assert.equal(volume._callbacks.size, 0);
  generator._isRequestingRegeneration = false;
  volume.OnModified("radius");
  assert.equal(generator.IsRequestingRegeneration(), false);
});

test("SetVolume unsubscribes from the volume it held before subscribing to the next (cpp:26-31)", () =>
{
  const first = new EveSphereVolume(), second = new EveSphereVolume(), generator = new EveDistributionPlacementGeneratorVolume();
  generator.SetVolume(first);
  assert.equal(first._callbacks.size, 1);
  generator.SetVolume(second);
  assert.equal(first._callbacks.size, 0, "the old volume is let go");
  assert.equal(second._callbacks.size, 1);
  generator._isRequestingRegeneration = false;
  first.OnModified("radius");
  assert.equal(generator.IsRequestingRegeneration(), false);
  second.OnModified("radius");
  assert.equal(generator.IsRequestingRegeneration(), true);
  generator.SetVolume(null);
  assert.equal(second._callbacks.size, 0);
  blue.desMan.FinalDelete(generator);
});