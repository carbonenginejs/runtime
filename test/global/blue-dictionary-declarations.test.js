import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { DictWriter } from "../../src/blue/formats/graph/DictWriter.js";
import { INotify } from "../../src/blue/exposure/INotify.js";

const be = CjsSchema.exposure;
const { propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

let sequence = 0;
const identity = () => `DictionaryDeclarations${++sequence}`;
// Types each key int32: a key no row maps is an unexposed (CJS) row under its own name.
const int32 = (Constructor, ...keys) => { for (const key of keys) meta.decorateField(Constructor, key, type.int32); };
// Strict: an attribute the class does not expose fails the read, as Carbon's DictReader does.
const read = (target, values, notify = null) => new DictReader({ strict: true }).ReadInto(target, values, notify);
const write = (target, options = {}) => new DictWriter().WriteObject(target, {}, options);
// The reader tells a notify target only through a cast to INotify (Carbon DictReader.cpp:162-168).
const notifier = calls =>
{
  class Notifier { OnModified(name) { calls.push(name); return true; } }
  meta.define(Notifier, { name: identity(), interfaces: [ INotify ] });
  return new Notifier();
};

test("same-owner stored members use exposed names without calling paired live accessors", () => {
  class Pair {
    _boosters = 1;
    get boosters() { assert.fail("paired getter"); }
    set boosters(_) { assert.fail("paired setter"); }
    GetValues() { assert.fail("canonical declarations are not fieldless"); }
  }
  int32(Pair, "_boosters", "boosters");
  meta.define(Pair, { name: identity(), members: [
    [ be.ATTR, "boosters", be.PERSIST | be.NOTIFY, "_boosters" ],
    [ meta.PROP, "boosters" ]
  ] });
  const value = new Pair();
  const calls = [];
  assert.deepEqual([...read(value, { boosters: 3 }, notifier(calls))], ["boosters"]);
  assert.equal(value._boosters, 3);
  assert.deepEqual(calls, ["boosters"]);
  assert.deepEqual(write(value), { boosters: 3 });
  assert.deepEqual(write(value, { persistOnly: true }), { boosters: 3 });
  assert.throws(() => read(value, { _boosters: 5 }), /Invalid attribute/);
});

test("declaring owner precedes role across inheritance and filters never fall through", () => {
  class Base {
    base = 10;
    otherBacking = 20;
    liveCalls = 0;
    get otherLive() { this.liveCalls++; return this.otherBacking; }
    set otherLive(value) { this.liveCalls++; this.otherBacking = value; }
  }
  int32(Base, "base", "otherLive");
  meta.define(Base, { name: identity(), members: [
    [ be.ATTR, "value", be.PERSIST, "base" ],
    [ meta.PROP_PERSISTED, "other", "otherLive" ]
  ] });
  class Derived extends Base {
    current = 30;
    own = 40;
    get live() { return this.current; }
    set live(value) { this.current = value; }
  }
  int32(Derived, "own", "live");
  meta.define(Derived, { name: identity(), members: [
    [ be.ATTR, "other", be.PERSIST, "own" ],
    [ meta.PROP_PERSISTED, "value", "live" ]
  ] });
  const target = new Derived();
  read(target, { value: 7, other: 8 });
  assert.equal(target.current, 7);
  assert.equal(target.base, 10);
  assert.equal(target.own, 8);
  assert.deepEqual(write(target), { other: 8, value: 7 });
  assert.deepEqual(write(target, { persistOnly: true }), { other: 8, value: 7 });
  assert.equal(target.liveCalls, 0, "derived storage bypasses the inherited live property");
  class ReadOnly extends Base { readonly = 9; }
  int32(ReadOnly, "readonly");
  meta.define(ReadOnly, { name: identity(), members: [
    [ be.ATTR, "value", be.READ, "readonly" ]
  ] });
  const locked = new ReadOnly();
  assert.equal(read(locked, { value: 99 }).size, 0);
  assert.equal(locked.base, 10);
  assert.equal(locked.readonly, 9);
  assert.equal(Object.hasOwn(write(locked, { persistOnly: true }), "value"), false);
  assert.equal(Object.hasOwn(write(locked, { roundTrip: true }), "value"), false);
});

test("persisted property-only and legacy accessor declarations call through their accessors", () => {
  class Live {
    stored = 1;
    get actual() { return this.stored; }
    set actual(value) { this.stored = value + 1; }
  }
  int32(Live, "actual");
  meta.define(Live, { name: identity(), members: [
    [ meta.PROP_PERSISTED, "publicValue", "actual" ]
  ] });
  const live = new Live();
  read(live, { publicValue: 4 });
  assert.equal(live.stored, 5);
  assert.deepEqual(write(live), { publicValue: 5 });
  assert.throws(() => read(live, { actual: 8 }), /Invalid attribute/);
  class Legacy extends Live {}
  int32(Legacy, "extra");
  meta.define(Legacy, { name: identity(), chainTo: Live });
  const legacy = new Legacy();
  read(legacy, { publicValue: 2, extra: 7 });
  assert.equal(legacy.extra, 7);
  assert.deepEqual(write(legacy), { extra: 7, publicValue: 3 });
  class LegacyAccessor {
    value = 1;
    get exposed() { return this.value; }
    set exposed(value) { this.value = value; }
  }
  int32(LegacyAccessor, "exposed");
  meta.define(LegacyAccessor, { name: identity(), members: [
    [ meta.PROP_PERSISTED, "exposed" ]
  ] });
  const accessor = new LegacyAccessor();
  read(accessor, { exposed: 11 });
  assert.equal(accessor.value, 11);
  assert.deepEqual(write(accessor), { exposed: 11 });
});

// A MAP_PROPERTY row has no storage (BlueExposureMacrosPython.h:182-230), so no index.
test("a property row has no storage index", () => {
  class IndexedLive {
    items = [1, 2];
    get live() { return this.items; }
    set live(_) { assert.fail("not reached"); }
  }
  int32(IndexedLive, "live");
  meta.define(IndexedLive, { name: identity(), members: [ [ meta.PROP_PERSISTED, "second", "live" ] ] });
  assert.equal(propertyRows(IndexedLive)[0].index, -1);
});

test("derived exposed names shadow inherited ones, and an unchained parent's names are not read", () => {
  class Base { base = 1; hidden = 2; }
  int32(Base, "base", "hidden");
  meta.define(Base, { name: identity(), members: [
    [ meta.ATTR, "value", 0, "base" ],
    [ meta.ATTR, "secret", 0, "hidden" ]
  ] });
  class Derived extends Base { own = 3; exact = 4; }
  int32(Derived, "own", "exact");
  meta.define(Derived, { name: identity(), members: [
    [ meta.ATTR, "value", 0, "own" ]
  ] });
  const target = new Derived();
  read(target, { exact: 6, value: 7 });
  assert.equal(target.exact, 6);
  assert.equal(target.own, 7);
  assert.equal(target.base, 1);
  for (const key of ["secret", "hidden", "unknown"]) {
    assert.throws(() => read(target, { [key]: 8 }), /Invalid attribute/);
  }
  assert.deepEqual(write(target), { value: 7, exact: 6 });
});

test("indexed scalars, references, deferred references and lists keep their addressed storage", () => {
  const rootName = identity(), leafName = identity();
  class Leaf { value = 0; parent = null; }
  int32(Leaf, "value");
  meta.decorateField(Leaf, "parent", type.rootRef(rootName));
  meta.define(Leaf, { name: leafName });
  class Root { slots = [null, null]; numbers = new Uint32Array([1, 2]); groups = [[]]; }
  // An indexed row takes its array's item type.
  meta.decorateField(Root, "slots", type.object.ref.array(leafName));
  meta.decorateField(Root, "numbers", type.array({ kind: "int32" }));
  meta.decorateField(Root, "groups", type.array({ kind: "list", itemType: leafName }));
  meta.define(Root, { name: rootName, members: [
    [ meta.ATTR_INDEX, "first", 0, 0, "slots" ],
    [ meta.ATTR_INDEX, "second", 0, 1, "slots" ],
    [ meta.ATTR_INDEX, "number", 0, 1, "numbers" ],
    [ meta.ATTR_INDEX, "children", 0, 0, "groups" ]
  ] });
  const target = new Root();
  const slots = target.slots, numbers = target.numbers, group = target.groups[0];
  read(target, { _id: "root", first: { _ref: "leaf" }, second: { _id: "leaf", value: 9, parent: { _ref: "root" } },
    number: 12, children: [{ _ref: "leaf" }, null] });
  assert.equal(target.slots, slots);
  assert.equal(target.numbers, numbers);
  assert.equal(target.groups[0], group);
  assert.equal(target.slots[0], target.slots[1]);
  assert.equal(target.slots[0].parent, target);
  assert.equal(target.groups[0][0], target.slots[0]);
  assert.equal(target.numbers[1], 12);
  const values = write(target, { refs: true, forceTypeTags: true, roundTrip: true });
  assert.equal(Object.hasOwn(values, "slots"), false);
  const restored = new DictReader().CreateObject(values);
  assert.equal(restored.slots[0], restored.slots[1]);
  assert.equal(restored.slots[0].parent, restored);
  assert.equal(restored.groups[0][0], restored.slots[0]);
});

test("stored accessors and invalid indexed destinations fail without side effects", () => {
  class Invalid { get trap() { assert.fail("stored accessor invoked"); } slots = [0]; }
  int32(Invalid, "trap");
  meta.decorateField(Invalid, "slots", type.array({ kind: "int32" }));
  meta.define(Invalid, { name: identity(), members: [
    [ meta.ATTR, "value", meta.PERSIST, "trap" ],
    [ meta.ATTR_INDEX, "beyond", 0, 2, "slots" ]
  ] });
  const value = new Invalid();
  assert.throws(() => read(value, { value: 1 }), /accessor/);
  assert.throws(() => write(value), /accessor/);
  assert.throws(() => read(value, { beyond: 1 }), /exceeds/);
});

test("declaration cache follows schema revisions and fieldless custom writers still work", () => {
  class Later { value = 2; }
  const reader = new DictReader();
  assert.equal(reader.FindEntry("public", Later), null);
  int32(Later, "value");
  meta.define(Later, { name: identity(), members: [
    [ meta.ATTR, "public", 0, "value" ]
  ] });
  assert.equal(reader.FindEntry("public", Later).name, "public");
  const target = new Later();
  read(target, { public: 6 });
  assert.deepEqual(write(target), { public: 6 });
  class Fieldless { GetValues() { return { custom: 8 }; } }
  meta.define(Fieldless, { name: identity() });
  assert.deepEqual(write(new Fieldless()), { custom: 8 });
});
