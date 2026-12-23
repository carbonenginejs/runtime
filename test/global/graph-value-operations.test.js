import { IRoot, blue } from "../../npm/dist/blue/index.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { be } from "../../npm/dist/blue/exposure/index.js";
import { meta as schemaMeta, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { IListNotify } from "../../npm/dist/blue/exposure/interfaces/IListNotify.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;


class Leaf
{
  name = "";
  weight = 1;
  position = new Float32Array(3);
}

class Special extends Leaf
{
  extra = 0;
}

class Row
{
  value = 0;
}

class Holder
{
  name = "";
  child = null;
  other = null;
  items = [];
  rows = [];
  slots = [ null, null ];
}

meta.decorateField(Leaf, "name", type.string);
meta.decorateField(Leaf, "weight", type.float32);
meta.decorateField(Leaf, "position", type.vec3);
meta.define({
  name: "GraphValueLeaf",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "position", meta.READWRITE | meta.PERSIST ]
  ]
})(Leaf);
meta.decorateField(Special, "extra", type.float32);
meta.define({
  name: "GraphValueSpecial",
  chainTo: Leaf,
  members: [
    [ meta.ATTR, "extra", meta.READWRITE | meta.PERSIST ]
  ]
})(Special);
meta.decorateField(Row, "value", type.float32);
meta.define({
  name: "GraphValueRow",
  members: [
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})(Row);
meta.decorateField(Holder, "name", type.string);
meta.decorateField(Holder, "child", type.object.ref("GraphValueLeaf"));
meta.decorateField(Holder, "other", type.object.ref());
meta.decorateField(Holder, "items", type.list("GraphValueLeaf"));
meta.decorateField(Holder, "rows", type.object.embed.array("GraphValueRow"));
meta.decorateField(Holder, "slots", type.object.ref.array("GraphValueLeaf"));
meta.define({
  name: "GraphValueHolder",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "other", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR_INDEX, "first", meta.READWRITE | meta.PERSIST, 0, "slots" ],
    [ meta.ATTR_INDEX, "second", meta.READWRITE | meta.PERSIST, 1, "slots" ]
  ]
})(Holder);

function leaf(name, weight = 1)
{
  const object = new Leaf();
  object.name = name;
  object.weight = weight;
  return object;
}

test("copyOverride shares what it returns, as Copier's m_override does, and the rest is copied", () =>
{
  const shared = leaf("shared");
  const copied = leaf("copied");
  const holder = new Holder();
  holder.child = shared;
  holder.items.push(shared, copied);

  const asked = [];
  const copyOverride = object =>
  {
    if (object !== holder) asked.push(object.name);
    return object === shared ? { result: Copier.OverrideResult.SUCCESS, dest: object } : { result: Copier.OverrideResult.FALLBACK };
  };

  // Carbon's own door for the override (Copier.cpp:23-27).
  const overriding = override =>
  {
    const copier = new Copier();
    copier.SetCopyOverrideCallback(override, null);
    return copier;
  };
  const clone = overriding(copyOverride).CloneTo(holder);
  assert.equal(clone.child, shared, "held by reference, not copied");
  assert.equal(clone.items[0], shared);
  assert.notEqual(clone.items[1], copied);
  assert.equal(clone.items[1].name, "copied");
  assert.deepEqual(asked, [ "shared", "shared", "copied" ], "asked at every sight, as CopyTo does");

  const target = new Holder();
  assert.equal(overriding(copyOverride).CopyTo(holder, target), target);
  assert.equal(target.child, shared);

  const failing = () => { throw new Error("override failed"); };
  assert.throws(() => overriding(failing).CloneTo(holder), /override failed/);

  // Without the option nothing outside the source is shared.
  assert.notEqual(new Copier().CloneTo(holder).child, shared);
});

test("clone rebuilds a separate graph, and copy writes into a target, keeping identity", () =>
{
  const shared = leaf("shared", 3);
  shared.position.set([ 1, 2, 3 ]);
  const holder = new Holder();
  holder.name = "h";
  holder.child = shared;
  holder.other = new Special();
  holder.items.push(shared);
  holder.rows.push(new Row());

  const clone = new Copier().CloneTo(holder);
  assert.equal(clone.constructor, Holder);
  assert.deepEqual(blue.classes.graph.GetValues(clone, { mask: ALL, skipGUIDs: true }), blue.classes.graph.GetValues(holder, { mask: ALL, skipGUIDs: true }));
  assert.notEqual(clone.child, shared);
  assert.equal(clone.items[0], clone.child, "sharing inside the graph is kept");
  assert.equal(clone.other.constructor, Special);
  assert.notEqual(clone.child.position, shared.position);

  const target = new Holder();
  const items = target.items;
  const changes = new Copier().CopyTo(holder, target);
  assert.equal(changes, target);
  assert.equal(target.items, items);
  assert.equal(target.name, "h");
  assert.notEqual(target.child, shared);
  assert.equal(target.items[0], target.child);
});

test("clone and copy replace a constructor's vector rows like Copier, and from assigns them", async t =>
{
  class Seeded
  {
    rows = [ Object.assign(new Row(), { value: 10 }), Object.assign(new Row(), { value: 20 }) ];
  }
  meta.decorateField(Seeded, "rows", type.object.embed.array("GraphValueRow"));
  meta.define({
    name: "GraphCloneSeededRows",
    members: [
      [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ]
    ]
  })(Seeded);

  for (const values of [ [], [ 10, 20 ], [ 7, 8, 9 ] ])
  {
    await t.test(`source rows ${JSON.stringify(values)}`, () =>
    {
      const source = new Seeded();
      source.rows = values.map(value => Object.assign(new Row(), { value }));
      const bag = blue.classes.graph.GetValues(source, { mask: ALL });
      const loaded = blue.classes.graph.ClassFrom(Seeded, bag, { mask: ALL });
      // A ported std::vector is assigned whole; the append on load is a structure list's (CE-240, graph-handlers.test.js).
      assert.deepEqual(loaded.rows.map(row => row.value), values);

      // Copier.cpp:37-40, 194-197 reaches BlueStructureList.h:185-195: vector assignment, not append.
      const copied = new Seeded();
      new Copier().CopyTo(source, copied);
      assert.deepEqual(copied.rows.map(row => row.value), values);

      const cloned = new Copier().CloneTo(source);
      assert.deepEqual(cloned.rows.map(row => row.value), values);
      assert.deepEqual(blue.classes.graph.GetValues(cloned, { mask: ALL, skipGUIDs: true }), blue.classes.graph.GetValues(copied, { mask: ALL, skipGUIDs: true }));
      assert.notEqual(cloned.rows, source.rows);
      for (let i = 0; i < source.rows.length; i++) assert.notEqual(cloned.rows[i], source.rows[i]);
      assert.deepEqual(new Copier().CloneTo(cloned).rows.map(row => row.value), values, "repeated cloning does not accumulate defaults");
      if (cloned.rows.length) cloned.rows[0].value = 99;
      assert.deepEqual(source.rows.map(row => row.value), values, "source rows remain independent");
    });
  }
});

// Objects that record what they are told, in one shared order.
const log = [];

class Watched
{
  name = "";
  weight = 1;
  quiet = 0;
  child = null;
  items = [];

  OnModified(member) { log.push([ "OnModified", this.name, member ]); }
}

class Started extends Watched
{
  Initialize() { log.push([ "Initialize", this.name ]); }
}

class Bare
{
  value = 0;
}

const NOTIFIED = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST | EDITFLAGS.NOTIFY;

meta.decorateField(Watched, "name", type.string);
meta.decorateField(Watched, "weight", type.float32);
meta.decorateField(Watched, "quiet", type.float32);
meta.decorateField(Watched, "child", type.object.ref("GraphWatched"));
meta.decorateField(Watched, "items", type.list("GraphWatched"));
meta.define({
  name: "GraphWatched",
  interfaces: [ INotify ],
  members: [
    [ meta.ATTR, "name", NOTIFIED ],
    [ meta.ATTR, "weight", NOTIFIED ],
    [ meta.ATTR, "quiet", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "child", NOTIFIED ],
    [ meta.ATTR, "items", NOTIFIED ]
  ]
})(Watched);
meta.define({ name: "GraphStarted", chainTo: Watched, interfaces: [ IInitialize, INotify ] })(Started);
meta.decorateField(Bare, "value", type.float32);
meta.define({
  name: "GraphBare",
  members: [
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})(Bare);

function watched(name)
{
  const object = new Watched();
  object.name = name;
  return object;
}

function started(name)
{
  const object = new Started();
  object.name = name;
  return object;
}

function told(run)
{
  log.length = 0;
  run();
  return log.slice();
}

test("Copier reports a changed float by its stored bits, without AreEqual tolerance", () =>
{
  const source = watched("a"), target = watched("a");

  // Carbon's memcmp sees a different stored float even inside AreEqual's tolerance (Copier.cpp:170-180).
  source.weight = Math.fround(1 + 1e-7);
  assert.deepEqual(told(() => new Copier().CopyTo(source, target)), [ [ "OnModified", "a", "weight" ] ]);
  assert.equal(target.weight, Math.fround(1 + 1e-7));
  source.weight = 2;
  assert.deepEqual(told(() => new Copier().CopyTo(source, target)), [ [ "OnModified", "a", "weight" ] ]);
});

test("copy gives Initialize at the end on a target that has it, even an existing one, with no OnModified", () =>
{
  const source = started("a"), target = started("b");

  assert.deepEqual(told(() => new Copier().CopyTo(source, target)), [ [ "Initialize", "a" ] ]);
  assert.deepEqual(told(() => new Copier().CopyTo(source, target)), [ [ "Initialize", "a" ] ], "Copier always initialises");
});

test("copy makes a new object for a reference and rebuilds a list, as Copier does", () =>
{
  const source = watched("a"), target = watched("a");
  const held = target.child = watched("held"), items = target.items;
  source.child = watched("held");
  source.items.push(watched("item"));
  target.items.push(watched("item"));

  const inList = target.items[0];
  new Copier().CopyTo(source, target);

  assert.notEqual(target.child, held);
  assert.notEqual(target.child, source.child);
  assert.equal(target.items, items);
  assert.notEqual(target.items[0], inList);
  assert.notEqual(target.items[0], source.items[0]);
});

test("copy and clone write PERSIST members only, and clone creates", () =>
{
  class Persisted
  {
    kept = 1;
    runtime = 2;
  }
  meta.decorateField(Persisted, "kept", type.float32);
  meta.decorateField(Persisted, "runtime", type.float32);
  meta.define({
    name: "GraphPersisted",
    members: [
      [ meta.ATTR, "kept", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "runtime", meta.READWRITE ]
    ]
  })(Persisted);

  const source = new Persisted();
  source.kept = 5;
  source.runtime = 6;

  assert.equal(new Copier().CloneTo(source).runtime, 2);
  const target = new Persisted();
  new Copier().CopyTo(source, target);
  assert.equal(target.kept, 5);
  assert.equal(target.runtime, 2);
});

test("the three routes agree for the object changed", () =>
{
  const run = route =>
  {
    const owner = watched("owner");
    owner.child = watched("child");
    return { told: told(() => route(owner)), weight: owner.child.weight };
  };

  // SetValues tells a changed object once, with its changed NOTIFY members as one list.
  const expected = { told: [ [ "OnModified", "child", [ "weight" ] ] ], weight: 5 };

  assert.deepEqual(run(owner => blue.classes.graph.SetValues(owner, { child: { _type: "GraphWatched", weight: 5 } })), expected);
  assert.deepEqual(run(owner => blue.classes.graph.SetValues(owner.child, { weight: 5 })), expected);
  assert.deepEqual(run(owner =>
  {
    owner.child.weight = 5;
    owner.child.OnModified([ "weight" ]);
  }), expected);
});

/** A list with its own operations, recording what is asked of it. */
class MappedList extends Array
{
  calls = [];

  ReplaceItems(items)
  {
    this.calls.push(this.length);
    this.length = 0;
    for (const item of items) this.push(item);
  }

  // A live set empties and refills through IList: our live list edits through values.
  Remove(index)
  {
    this.calls.push(this.length);
    if (index === -1) this.length = 0;
  }

  Append(item)
  {
    this.push(item);
    return true;
  }
}

class Listed
{
  name = "";
  mapped = new MappedList();
  plain = [];
  events = [];

  OnListModified(event, key, key2, value, target) { this.events.push([ event, key, (value ?? {}).name ?? null, target.length ]); }
}

meta.decorateField(Listed, "name", type.string);
meta.decorateField(Listed, "mapped", type.list("GraphValueLeaf"));
meta.decorateField(Listed, "plain", type.list("GraphValueLeaf"));
meta.define({
  name: "GraphListed",
  interfaces: [ IListNotify ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mapped", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "plain", meta.READWRITE | meta.PERSIST ]
  ]
})(Listed);

const UNLOADSTART = 0x100000, INSERTED = 0x2;

test("copy tells every changed PERSIST member, whether or not it is NOTIFY, as Copier does", () =>
{
  const source = watched("a"), target = watched("a");
  source.quiet = 5;

  assert.deepEqual(told(() => new Copier().CopyTo(source, target)), [ [ "OnModified", "a", "quiet" ] ]);
});

test("copy tells a new child only what differs from its defaults", () =>
{
  const source = watched("a"), target = watched("a");
  source.child = watched("kid");

  assert.deepEqual(told(() => new Copier().CopyTo(source, target)), [ [ "OnModified", "kid", "name" ], [ "OnModified", "a", "child" ] ]);
});

test("Copier fills plain arrays without inventing a BlueList observer", () =>
{
  const source = new Listed(), target = new Listed();
  source.plain.push(leaf("a"), leaf("b"));

  assert.equal(new Copier().CopyTo(source, target), target);
  assert.deepEqual(target.plain.map(item => item.name), [ "a", "b" ]);
  assert.notEqual(target.plain[0], source.plain[0]);
  assert.deepEqual(target.events, []);

  const emptied = new Listed();
  new Copier().CopyTo(new Listed(), emptied);
  assert.deepEqual(emptied.events, []);
});

