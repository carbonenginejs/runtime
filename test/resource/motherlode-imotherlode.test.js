import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { blue, BlueAsyncRes, BlueResMan, MotherLode, getMotherLodeKey } from "../../npm/dist/blue/index.js";
import { IMotherLode } from "../../npm/dist/blue/interfaces/IMotherLode.js";

let previous;
beforeEach(() => { previous = blue.resMan; blue.resMan = new BlueResMan(); });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previous; } });

/** A registry with one plain resource under a key. */
function lodeWithOne()
{
  const motherLode = new MotherLode({ cacheSize: 1024, now: () => 0 });
  const key = getMotherLodeKey("res:/data/one.bin");
  motherLode.Insert(key, new BlueAsyncRes(), { time: 0 });
  return { motherLode, key };
}

test("MotherLode is an IMotherLode and answers for it (MotherLode.h:50-52, MotherLode_Blue.cpp:17)", () =>
{
  const { motherLode } = lodeWithOne();
  assert.equal(motherLode.QueryInterface(IMotherLode), motherLode);
  assert.deepEqual({ ...MotherLode.ResourceCaching }, { CACHING_NOT_ALLOWED: 0, CACHING_ALLOWED: 1 });
  assert.deepEqual({ ...MotherLode.LookupResult }, { LOOKUP_FAILED: 0, LOOKUP_SUCCESS: 1, LOOKUP_CACHED: 2 });
});

test("IRoot's no-argument Lock and Unlock leave the eviction pins alone", () =>
{
  const { motherLode, key } = lodeWithOne();
  assert.equal(motherLode.Pin(key), 1);
  motherLode.Lock();
  motherLode.Unlock();
  motherLode.Unlock();
  assert.equal(motherLode.GetStats().locked, 1);
  assert.equal(motherLode.Unpin(key), 0);
});

test("Destruct clears every object, as ~MotherLode does (MotherLode.cpp:51-54)", () =>
{
  const { motherLode, key } = lodeWithOne();
  assert.equal(motherLode.Destruct(), true);
  assert.equal(motherLode.HasKey(key), false);
  assert.equal(motherLode.GetSize(), 0);
});
