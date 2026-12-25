import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { blue, IListNotify } from "../../npm/dist/blue/index.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";

// Remove and Clear only take an item out of a list: it stays alive. What ends an item does so through the row of the
// member that holds the list (type.list): an owned member's item waits for claims, a boundary member's ends at once.

const blueUrl = new URL("../../npm/dist/blue/index.js", import.meta.url).href;
const beUrl = new URL("../../npm/dist/blue/exposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../npm/dist/blue/exposure/index.js", import.meta.url).href;
const graphUrl = new URL("../../npm/dist/blue/exposure/graph/index.js", import.meta.url).href;

/** Compiles decorated source as the build does (2023-11 decorators) and imports it. */
function load(source)
{
  const header = `import { BlueList, IRoot } from ${JSON.stringify(blueUrl)}; import { ICjsGraphRoot } from ${JSON.stringify(graphUrl)};
import { exposure as be } from ${JSON.stringify(beUrl)}; import { meta, type } from ${JSON.stringify(schemaUrl)};\n`;
  const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { ReleaseLeaf, ReleaseOwner } = await load(`
  @be.define({ name: "ListReleaseLeaf" })
  export class ReleaseLeaf extends IRoot
  {
    ends = 0;
    OnDestruct(options) { this.ends++; this.options = options; }
  }

  @meta.define({ name: "ListReleaseOwner", boundaries: [ "roots" ] })
  export class ReleaseOwner extends ICjsGraphRoot
  {
    @type.list("IRoot")
    items = new BlueList();

    @type.list("IRoot")
    roots = new BlueList();
  }
`);

const manager = blue.desMan;
await manager.Initialize(blue);
const entryOf = object => manager._pending.find(entry => (entry ?? {}).object === object);

test("Remove and Clear leave the item alive, in a boundary member's list too", () =>
{
  const owner = new ReleaseOwner(), leaves = Array.from({ length: 4 }, () => new ReleaseLeaf());
  for (const list of [ owner.items, owner.roots ])
  {
    for (const leaf of leaves) list.Append(leaf);
    list.Remove(0);
    list.pop();
    list.Clear();
    assert.equal(list.length, 0);
  }

  for (const leaf of leaves)
  {
    assert.equal(leaf.IsPendingDestruct(), false);
    assert.equal(leaf.IsDestructed(), false);
  }
});

test("a list's DestructItem queues an owned member's item and ends a boundary member's at once", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), item = new ReleaseLeaf(), root = new ReleaseLeaf();
  owner.items.Append(item);
  owner.roots.Append(root);

  assert.equal(owner.items.DestructItem(item), true);
  assert.equal(owner.roots.DestructItem(root), true);
  assert.equal(owner.roots.DestructItem(root), false, "the list no longer holds it");

  assert.deepEqual([ owner.items.length, owner.roots.length ], [ 0, 0 ]);
  assert.equal(item.IsPendingDestruct(), true);
  assert.equal(entryOf(item).options, null);
  assert.equal(root.IsDestructed(), true);
  assert.equal(root.ends, 1);
});

test("DestructAllItems empties the list with one notice and ends each item as DestructItem does", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), leaves = Array.from({ length: 4 }, () => new ReleaseLeaf()), events = [];
  for (const leaf of leaves.slice(0, 2)) owner.items.Append(leaf);
  for (const leaf of leaves.slice(2)) owner.roots.Append(leaf);
  const observer = new IListNotify();
  observer.OnListModified = event => events.push(event);
  owner.roots.SetNotify(observer);

  owner.items.DestructAllItems();
  owner.roots.DestructAllItems();
  owner.roots.DestructAllItems();

  assert.deepEqual(events, [ BLUELISTEVENT.BELIST_UNLOADSTART ], "an empty list tells nobody");
  assert.deepEqual([ owner.items.length, owner.roots.length ], [ 0, 0 ]);
  assert.deepEqual(leaves.map(leaf => leaf.IsPendingDestruct()), [ true, true, false, false ]);
  assert.deepEqual(leaves.map(leaf => leaf.IsDestructed()), [ false, false, true, true ]);
});

test("overwriting ends the old item: Replace, and ReplaceItems for what the new contents leave out", () =>
{
  const owner = new ReleaseOwner(), [ a, b, c ] = [ new ReleaseLeaf(), new ReleaseLeaf(), new ReleaseLeaf() ];
  owner.roots.Append(a);
  owner.roots.Append(b);

  owner.roots.Replace(0, c);
  assert.equal(a.IsDestructed(), true);
  assert.equal(c.IsDestructed(), false);

  owner.roots.ReplaceItems([ c ]);
  assert.equal(b.IsDestructed(), true);
  assert.equal(c.IsDestructed(), false, "an item the new contents hold is kept");
});

test("a throwing observer undoes nothing: the item stays erased and the throw leaves before its release", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), item = new ReleaseLeaf();
  owner.items.Append(item);
  const observer = new IListNotify();
  observer.OnListModified = () => { throw new Error("list notify failed"); };
  owner.items.SetNotify(observer);

  assert.throws(() => owner.items.DestructItem(item), /list notify failed/);
  assert.equal(owner.items.length, 0);
  assert.equal(item.IsPendingDestruct(), false);
});

test("the desMan's DestructItem releases a list's item once, with its options", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), item = new ReleaseLeaf();
  owner.items.Append(item);
  const options = { parent: owner, member: "items", item };

  assert.equal(manager.DestructItem(options), true);
  assert.equal(item.IsPendingDestruct(), true);
  assert.equal(entryOf(item).options, options);
  assert.equal(manager._pending.filter(entry => (entry ?? {}).object === item).length, 1);
});

test("DestructItem on a boundary member ends the item once", () =>
{
  const owner = new ReleaseOwner(), root = new ReleaseLeaf();
  owner.roots.Append(root);

  assert.equal(manager.DestructItem({ parent: owner, member: "roots", item: root }), true);

  assert.equal(root.IsDestructed(), true);
  assert.equal(root.ends, 1);
  assert.equal(owner.roots.length, 0);
});

test("ending the owner ends its boundary member's items and queues its owned member's", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), item = new ReleaseLeaf(), root = new ReleaseLeaf();
  owner.items.Append(item);
  owner.roots.Append(root);

  manager.FinalDelete(owner);

  assert.equal(root.IsDestructed(), true);
  assert.equal(root.ends, 1);
  assert.equal(item.IsPendingDestruct(), true);
});
