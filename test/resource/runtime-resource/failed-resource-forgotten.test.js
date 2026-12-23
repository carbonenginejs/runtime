// A failed resource that nothing uses is forgotten, as Carbon frees a failed geometry with its last reference
// (MotherLode.cpp:360-390).
import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan, IBlueAsyncResNotifyTarget } from "../../../npm/dist/blue/index.js";
import { TriGeometryRes } from "../../../npm/dist/trinity/resources/index.js";
import { CjsGr2Format } from "../../../npm/dist/resource/formats/gr2/index.js";
import { failResourceFixture, pendingResourceFixture, prepareResourceFixture, resourceIdentityFixture } from "../../support/resourceFixtures.js";

const KEY = "res:/hull.gr2";

class Owner extends IBlueAsyncResNotifyTarget
{
  RebuildCachedData() {}
  ReleaseCachedData() {}
  RemoveCachedData() {}
  IsDestructed() { return false; }
}

/** A manager whose cache holds one geometry, last used at 1000 ms. */
function setup(t, finish)
{
  const previous = blue.resMan, manager = blue.resMan = new BlueResMan();
  t.after(() => { blue.resMan = previous; });
  const geometry = resourceIdentityFixture(new TriGeometryRes(), KEY);
  manager.motherLode.Insert(KEY, geometry);
  finish(pendingResourceFixture(geometry));
  geometry._lastUsedTime = 1000;
  const sweep = time => manager.motherLode.PurgeInactive({ time, maxIdleMilliseconds: manager.autoPurgeMaxIdleMilliseconds }).purgedKeys;
  return { manager, geometry, sweep };
}

const fail = geometry => failResourceFixture(geometry, new Error("Failed to fetch"));

test("a failed resource without an owner is forgotten after 1 second without use, the setting's default", t =>
{
  const { manager, geometry, sweep } = setup(t, fail);

  assert.equal(manager.failedResourceTime, 1);
  assert.deepEqual(sweep(1999), []);
  assert.deepEqual(sweep(2000), [ KEY ]);
  assert.equal(manager.motherLode.Lookup(KEY), null);

  // The handle stays failed: whoever still holds it does not load it again.
  assert.equal(geometry.IsGood(), false);
  assert.equal(geometry.IsPrepared(), true);
  assert.equal(geometry.IsLoading(), false);
  assert.equal(manager.GetResourceStatus(geometry).error.message, "Failed to fetch");
});

test("the next request after it is forgotten makes a new handle that loads the file again", t =>
{
  const previous = blue.resMan;
  const manager = blue.resMan = new BlueResMan({ source: { Read() { return new Promise(() => {}); } } });
  t.after(() => { blue.resMan = previous; });
  manager.RegisterExtension("gr2", TriGeometryRes, CjsGr2Format);
  const geometry = resourceIdentityFixture(new TriGeometryRes(), KEY);
  manager.motherLode.Insert(KEY, geometry);
  fail(pendingResourceFixture(geometry));
  geometry._lastUsedTime = 1000;
  assert.deepEqual(manager.motherLode.PurgeInactive({ time: 2000, maxIdleMilliseconds: manager.autoPurgeMaxIdleMilliseconds }).purgedKeys, [ KEY ]);

  const again = manager.GetResource(KEY);
  assert.notEqual(again, geometry);
  assert.equal(again.IsLoading(), true);
  assert.equal(manager.motherLode.Lookup(KEY), again);
  assert.equal(geometry.IsGood(), false, "the old handle stays failed");
});

test("the setting says how long, and 0 keeps a failed resource as long as any other", t =>
{
  const { manager, sweep } = setup(t, fail);

  manager.failedResourceTime = 0;
  assert.deepEqual(sweep(60000), []);
  manager.failedResourceTime = 2;
  assert.deepEqual(sweep(2999), []);
  assert.deepEqual(sweep(3000), [ KEY ]);
});

test("the setting is resMan's own member", () =>
{
  const { owner, key } = blue.settings.FindSetting("resManFailedResourceTime");
  assert.equal(owner, blue.resMan);
  assert.equal(key, "failedResourceTime");
  assert.equal(blue.settings.GetDefault("resManFailedResourceTime"), 1);
});

test("a failed resource with an owner is kept until the owner lets go", t =>
{
  const { manager, geometry, sweep } = setup(t, fail), owner = new Owner();

  manager.notify.Add(owner, geometry);
  assert.deepEqual(sweep(50000), []);
  manager.notify.Remove(owner, geometry);
  assert.deepEqual(sweep(51000), [ KEY ]);
});

test("a failed resource that is pinned, or was used within the time, is kept", t =>
{
  const { manager, geometry, sweep } = setup(t, fail);

  manager.motherLode.Pin(KEY);
  assert.deepEqual(sweep(50000), []);
  manager.motherLode.Unpin(KEY);
  geometry._lastUsedTime = 50500;
  assert.deepEqual(sweep(51000), []);
  assert.deepEqual(sweep(51500), [ KEY ]);
});

test("a loaded resource and one still loading are left to the idle limit", t =>
{
  for (const finish of [ prepareResourceFixture, () => {} ])
  {
    const { sweep } = setup(t, finish);
    assert.deepEqual(sweep(60000), []);
  }
});
