import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../npm/dist/blue/index.js";
import { be } from "../../npm/dist/blue/exposure/index.js";

// The pending list keeps each entry's slot in the object's state and takes an entry off by leaving null in its slot,
// so claiming and ending cost the same at any size, and the pass ends objects in the order they were marked.

/** The order the pass ends leaves in. */
const ended = [];

class QueueLeaf extends IRoot
{
  OnDestruct(options)
  {
    ended.push(this);
  }
}
be.define({ name: "DesManQueueLeaf", inherit: [IRoot] })(QueueLeaf);

const manager = blue.desMan;
await manager.Initialize(blue);

/** A small deterministic shuffle, so a failure repeats. */
function shuffled(values, seed)
{
  const out = values.slice();
  for (let i = out.length - 1; i > 0; i--)
  {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const j = seed % (i + 1);
    [ out[i], out[j] ] = [ out[j], out[i] ];
  }
  return out;
}

/** Every entry's object knows its slot, and the count leaves the nulls out. */
function assertSlots()
{
  let count = 0;
  manager._pending.forEach((entry, index) =>
  {
    if (entry === null) return;
    count++;
    assert.equal(entry.object.__cjs.pendingIndex, index);
  });
  assert.equal(manager._pendingCount, count);
}

test("claims in any order leave exactly the unclaimed ended, in the order they were marked", t =>
{
  const maxTime = manager.maxTimeForPendingDeletes;
  t.after(() =>
  {
    manager.maxTimeForPendingDeletes = maxTime;
    manager.ProcessAllPendingDeletes();
  });
  manager.ProcessAllPendingDeletes();

  const leaves = Array.from({ length: 2000 }, () => new QueueLeaf());
  for (const leaf of leaves) manager.ReleaseListItem(leaf);
  assert.equal(manager._pendingCount, leaves.length);
  assertSlots();

  const claimed = new Set(shuffled(leaves, 7).slice(0, 1000));
  for (const leaf of shuffled([ ...claimed ], 11)) manager.Claim(leaf);
  assert.equal(manager._pendingCount, 1000);
  assertSlots();
  for (const leaf of claimed) assert.equal(leaf.__cjs.pendingIndex, -1);

  manager.BeginClaimsWalk();
  manager.EndClaimsWalk();
  manager.maxTimeForPendingDeletes = 0;
  ended.length = 0;
  manager.ProcessPendingDeletes();

  assert.equal(manager._pending.length, 0, "the pass compacts the list");
  for (const leaf of leaves) assert.equal(leaf.IsDestructed(), !claimed.has(leaf));
  assert.deepEqual(ended, leaves.filter(leaf => !claimed.has(leaf)), "in the order they were marked");
});

test("two objects marked in order end in that order, as a holder's members are released", t =>
{
  const maxTime = manager.maxTimeForPendingDeletes;
  t.after(() =>
  {
    manager.maxTimeForPendingDeletes = maxTime;
    manager.ProcessAllPendingDeletes();
  });
  manager.ProcessAllPendingDeletes();
  manager.maxTimeForPendingDeletes = 0;

  const first = new QueueLeaf(), second = new QueueLeaf(), between = new QueueLeaf();
  manager.ReleaseListItem(first);
  manager.ReleaseListItem(between);
  manager.ReleaseListItem(second);
  manager.Claim(between);
  manager.BeginClaimsWalk();
  manager.EndClaimsWalk();
  ended.length = 0;
  manager.ProcessPendingDeletes();
  assert.deepEqual(ended, [ first, second ]);

  const [ a, b ] = [ new QueueLeaf(), new QueueLeaf() ];
  manager.ReleaseListItem(a);
  manager.ReleaseListItem(b);
  ended.length = 0;
  manager.ProcessAllPendingDeletes();
  assert.deepEqual(ended, [ a, b ], "ProcessAllPendingDeletes keeps the order too");
});

test("an entry ends only once a claims walk begun after its mark has ended", t =>
{
  const maxTime = manager.maxTimeForPendingDeletes;
  t.after(() =>
  {
    manager.maxTimeForPendingDeletes = maxTime;
    manager.ProcessAllPendingDeletes();
  });
  manager.ProcessAllPendingDeletes();
  manager.maxTimeForPendingDeletes = 0;

  const before = Array.from({ length: 50 }, () => new QueueLeaf());
  for (const leaf of before) manager.ReleaseListItem(leaf);
  manager.BeginClaimsWalk();
  const during = Array.from({ length: 50 }, () => new QueueLeaf());
  for (const leaf of shuffled(during, 3)) manager.ReleaseListItem(leaf);
  manager.EndClaimsWalk();

  manager.ProcessPendingDeletes();
  for (const leaf of before) assert.equal(leaf.IsDestructed(), true);
  for (const leaf of during) assert.equal(leaf.IsPendingDestruct(), true, "marked after the walk began");
  assertSlots();

  manager.BeginClaimsWalk();
  manager.EndClaimsWalk();
  manager.ProcessPendingDeletes();
  for (const leaf of during) assert.equal(leaf.IsDestructed(), true);
});

test("an entry whose object ended meanwhile goes unended, and the others still end", t =>
{
  const maxTime = manager.maxTimeForPendingDeletes;
  t.after(() =>
  {
    manager.maxTimeForPendingDeletes = maxTime;
    manager.ProcessAllPendingDeletes();
  });
  manager.ProcessAllPendingDeletes();
  manager.maxTimeForPendingDeletes = 0;

  const [ a, b, c ] = [ new QueueLeaf(), new QueueLeaf(), new QueueLeaf() ];
  for (const leaf of [ a, b, c ]) manager.ReleaseListItem(leaf);
  manager.SetIndestructible(b);
  manager.BeginClaimsWalk();
  manager.EndClaimsWalk();
  manager.ProcessPendingDeletes();

  assert.equal(manager._pendingCount, 0);
  assert.equal(a.IsDestructed(), true);
  assert.equal(b.IsDestructed(), false);
  assert.equal(c.IsDestructed(), true);
});
