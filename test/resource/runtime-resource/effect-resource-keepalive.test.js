import assert from "node:assert/strict";
import test from "node:test";
import { BlueAsyncRes, blue } from "../../../npm/dist/blue/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";
import { TriDevice } from "../../../npm/dist/trinity/core/device/TriDevice.js";

test("effect KeepAlive renews its resource and owner link after device registration", t =>
{
  const effect = new Tr2Effect(), resource = new BlueAsyncRes();
  const manager = blue.resMan, previousTime = manager.activityTime;
  resource.path = "res:/synthetic-effect.sm_depth";
  effect.effectResource = resource;
  resource.AddNotifyTarget(effect);
  const calls = [];
  const isGood = resource.IsGood;
  t.mock.method(resource, "IsGood", owner =>
  {
    calls.push(owner);
    assert.ok(TriDevice.GetResourcesRegistered().includes(effect));
    return isGood.call(resource, owner);
  });
  t.after(() =>
  {
    resource.RemoveNotifyTarget(effect);
    TriDevice.UnregisterResource(effect);
    manager.activityTime = previousTime;
  });

  for (const good of [false, true])
  {
    resource._SetGood(good);
    manager.activityTime = previousTime + (good ? 20 : 10);
    effect.KeepAlive();
    assert.equal(resource._lastUsedTime, manager.activityTime);
    assert.equal(manager.notify.GetByOwner(effect)[0].lastUsed, manager.activityTime);
  }
  assert.deepEqual(calls, [effect, effect]);
});

test("effect KeepAlive exposes a missing notify link instead of silently renewing nothing", t =>
{
  const effect = new Tr2Effect();
  effect.effectResource = new BlueAsyncRes();
  t.after(() => TriDevice.UnregisterResource(effect));
  assert.throws(() => effect.KeepAlive(), /without a notify link/);
});

test("effect KeepAlive registers device residency without an effect resource", t =>
{
  const effect = new Tr2Effect();
  t.after(() => TriDevice.UnregisterResource(effect));
  effect.KeepAlive();
  assert.ok(TriDevice.GetResourcesRegistered().includes(effect));
});
