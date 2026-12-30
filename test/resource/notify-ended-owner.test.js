import assert from "node:assert/strict";
import test from "node:test";
import { BlueResMan, BlueAsyncRes, MotherLode, blue } from "../../npm/dist/blue/index.js";
import { CjsAvatarDoll } from "../../npm/dist/character/avatar/CjsAvatarDoll.js";
import { CjsGraphState } from "../../npm/dist/blue/exposure/graph/CjsGraphState.js";

/** Leave an actual ended doll's untracked link for the purge safety net. */
function fixture(t)
{
  const previous = blue.resMan;
  const manager = new BlueResMan({ motherLode: new MotherLode({ now: () => 100 }), autoPurgePolicy: false });
  manager.linkExpirySeconds = 1;
  manager.activityTime = 100;
  blue.resMan = manager;
  t.after(() => { blue.resMan = previous; });
  const owner = new CjsAvatarDoll(), resource = new BlueAsyncRes();
  resource.AddNotifyTarget(owner);
  assert.equal(owner.Destruct(), true);
  assert.equal(manager.notify.GetByOwner(owner).length, 1);
  t.mock.method(owner, "RemoveCachedData", () => assert.fail("ended owner must receive no expiry callback"));
  return { manager, owner, resource };
}

test("PurgeInactive drops a fresh ended-owner link without expiring live or pending owners", t =>
{
  const { manager, owner, resource } = fixture(t);
  const live = new CjsAvatarDoll(), pending = new CjsAvatarDoll();
  pending.__cjs = new CjsGraphState();
  pending.__cjs.state = CjsGraphState.State.PENDING;
  resource.AddNotifyTarget(live);
  resource.AddNotifyTarget(pending);
  t.after(() => { resource.RemoveNotifyTarget(live); resource.RemoveNotifyTarget(pending); });
  manager.PurgeInactive({ time: 101 });
  assert.equal(manager.notify.GetByOwner(owner).length, 0);
  assert.deepEqual(manager.notify.GetByResource(resource).map(link => link.owner), [live, pending]);
});

test("age expiry drops an ended owner without RemoveCachedData", t =>
{
  const { manager, owner, resource } = fixture(t);
  manager.notify.Update(2000);
  assert.equal(manager.notify.GetByOwner(owner).length, 0);
  assert.equal(manager.notify.GetByResource(resource).length, 0);
});

test("Clear drops an ended owner through the same link-release path without a callback", t =>
{
  const { manager, owner } = fixture(t);
  manager.notify.Clear();
  assert.equal(manager.notify.GetByOwner(owner).length, 0);
});
