import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { DictWriter } from "../../src/blue/formats/graph/DictWriter.js";
import { BlueAsyncRes } from "../../src/blue/resman/BlueAsyncRes.js";
import { exportCarbonValue } from "../../src/blue/schema/types/carbonTypes.js";
import { GetResources } from "../../src/blue/getResources.js";
import { blue, BlueResMan, CjsLoadingObject, getMotherLodeKey } from "../../src/blue/index.js";
import { ResourceHandlerMode } from "../../src/global/consts/resourceHandlerMode.js";
import { GraphMemberFlags } from "../../src/global/blueexposure/graphTypes.js";
const { memberRows, propertyRows, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);
const be = CjsSchema.exposure;

let sequence = 0;
const name = () => `ResourceDeclaration${++sequence}`;
const poison = () => { throw new Error("resource evaluated"); };
const incoming = key => Object.defineProperty({}, key, { enumerable: true, get: poison });
const write = (target, options = {}) => new DictWriter().WriteObject(target, {}, options);
/** A default instance's values, in full and type-tagged, as SofValuesBuilder.populateDefaults writes them. */
const defaults = Constructor => CjsGraph.get(new Constructor(), { full: true, persistOnly: false, forceTypeTags: true });
const runtimeOnly = row => (row.flags & GraphMemberFlags.RUNTIMEONLY) !== 0;

test("resource decorator preserves the canonical rootRef fact", () => {
  class Resource {}
  class Owner { cache = null; }
  meta.decorateField(Owner, "cache", type.resource(Resource));
  meta.define(Owner, { name: name() });
  const field = memberRows(Owner).find(field => field.name === "cache");
  assert.equal(field.edgeKind, "ref");
  assert.equal(runtimeOnly(field), true);
});

// A property's flags are derived from its accessors and persisted (decision 2026-10-18).
for (const persisted of [false, true]) {
  test(`resource exclusions precede property flags, persisted ${persisted}`, () => {
    class Owner { path = "path"; get cache() { return poison(); } set cache(_) { poison(); } }
    meta.decorateField(Owner, "cache", type.resource("Resource"));
    meta.decorateField(Owner, "path", type.string);
    meta.define(Owner, { name: name(), members: [
      [ persisted ? be.PROP_PERSISTED : be.PROP, "cache" ]
    ] });
    const target = new Owner();
    for (const options of [{}, { persistOnly: true }, { roundTrip: true }, { defaults: true }]) {
      assert.equal(Object.hasOwn(write(target, options), "cache"), false);
      assert.equal(Object.hasOwn(CjsGraph.get(target, { full: true, persistOnly: false, ...options }), "cache"), false);
    }
    assert.equal(new DictReader().ReadInto(target, incoming("cache")).size, 0);
    assert.equal(CjsGraph.set(target, incoming("cache")), false);
    assert.equal(Object.hasOwn(defaults(Owner), "cache"), false);
  });
}

test("selected resource claims its exposed name before reading input", () => {
  class Base { old = 1; }
  meta.decorateField(Base, "old", type.int32);
  meta.define(Base, { name: name(), members: [ [ be.ATTR, "cache", be.PERSIST, "old" ] ] });
  class Owner extends Base { cache = null; real = 2; }
  meta.decorateField(Owner, "cache", type.resource());
  meta.decorateField(Owner, "real", type.int32);
  meta.define(Owner, { name: name(), members: [ [ be.ATTR, "cache", be.PERSIST ] ] });
  const target = new Owner();
  const values = incoming("cache");
  values.real = 3;
  new DictReader().ReadInto(target, values);
  assert.equal(target.real, 3);
  assert.equal(target.old, 1);
  assert.deepEqual(write(target), { real: 3 });
});

test("defaults never snapshot a Stage-3 resource field's payload", () => {
  const metadata = Object.create(null);
  type.resource("Resource")(undefined, { kind: "field", name: "cache", metadata, addInitializer() {} });
  class Owner { constructor() { this.cache = incoming("loaded"); } }
  meta.define({ name: name() })(Owner, { kind: "class", metadata });
  assert.deepEqual(defaults(Owner), { _type: getRegisteredClassName(Owner) });
});

test("defaults never snapshot mapped Stage-3 resource storage", () => {
  const metadata = Object.create(null);
  const context = { kind: "field", name: "_cache", metadata, addInitializer() {} };
  type.resource("Resource")(undefined, context);
  class Owner { constructor() { this._cache = incoming("loaded"); } }
  // The row is a line of the bag; the member's decorator declares its type.
  meta.define({ name: name(), members: [ [ meta.ATTR, "cache", meta.NONE, "_cache" ] ] })(Owner, { kind: "class", metadata });
  assert.deepEqual(defaults(Owner), { _type: getRegisteredClassName(Owner) });
});

test("derived ordinary type replaces resource marker while a row mapping the inherited member retains it", () => {
  // The edges name a registered class: GetResources walks the declared graph and throws on an unknown one.
  class Base { cache = null; }
  meta.decorateField(Base, "cache", type.resource("BlueAsyncRes"));
  meta.define(Base, { name: name() });
  class Ordinary extends Base {}
  meta.decorateField(Ordinary, "cache", type.rootRef("BlueAsyncRes"));
  meta.define(Ordinary, { name: name() });
  assert.equal(runtimeOnly(rowsOf(Ordinary).find(field => field.name === "cache")), false);
  class StillResource extends Base {}
  meta.define(StillResource, { name: name(), members: [ [ meta.ATTR, "cache", meta.PERSIST ] ] });
  assert.equal(runtimeOnly(memberRows(StillResource)[0]), true);
  assert.equal(new DictReader().ReadInto(new StillResource(), incoming("cache")).size, 0);
  const resource = new StillResource();
  Object.defineProperty(resource, "cache", { get: poison });
  assert.equal(Object.hasOwn(write(resource), "cache"), false);
  assert.equal(Object.hasOwn(defaults(StillResource), "cache"), false);
  const traversed = new StillResource();
  traversed.cache = new BlueAsyncRes();
  assert.deepEqual(GetResources(traversed, []), [traversed.cache]);
});

test("metadata-only type inheritance never crosses roles, slots or explicit declarations", () => {
  class Base { cache = null; }
  meta.decorateField(Base, "cache", type.resource("Resource"));
  meta.define(Base, { name: name() });
  class Property extends Base { get cache() { return null; } }
  meta.define(Property, { name: name(), members: [ [ meta.PROP_RO, "cache" ] ] });
  assert.equal(runtimeOnly(propertyRows(Property)[0]), false);
  class Explicit extends Base {}
  meta.define(Explicit, { name: name(), members: [{ name: "cache", key: "cache", exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }] });
  assert.equal(runtimeOnly(memberRows(Explicit)[0]), false);
  class IndexedBase { slots = [null, null]; }
  meta.define(IndexedBase, { name: name(), fields: { slots: {
    declaration: { name: "cache", index: 0 }, type: { kind: "rootRef", runtimeOnly: true }
  } } });
  class Indexed extends IndexedBase {}
  meta.define(Indexed, { name: name(), fields: { slots: { declaration: { name: "other", index: 1 }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } } } });
  assert.equal(runtimeOnly(memberRows(Indexed)[0]), false);
  assert.equal(runtimeOnly(memberRows(Base)[0]), true);
});

test("dictionary collection routes filter nested resource state", () => {
  class Child { authored = 1; get cache() { return poison(); } }
  meta.decorateField(Child, "authored", type.int32);
  meta.decorateField(Child, "cache", type.resource("Resource"));
  meta.define(Child, { name: name(), members: [ [ meta.PROP_RO, "cache" ] ] });
  const child = new Child();
  Object.defineProperty(child, "cache", { enumerable: true, get: poison });
  class Parent { map = new Map([["child", child]]); set = new Set([child]); raw = { nested: new Map([["child", child]]) }; }
  meta.decorateField(Parent, "map", type.map({ kind: "rootRef", className: Child }));
  meta.decorateField(Parent, "set", type.set({ kind: "rootRef", className: Child }));
  meta.decorateField(Parent, "raw", type.rawStruct("Raw"));
  meta.define(Parent, { name: name() });
  const target = new Parent();
  const values = write(target);
  assert.equal(values.map.child.authored, 1);
  // The set and the raw struct hold the same child, so each is a reference to it.
  assert.deepEqual(values.set[0], { _ref: values.map.child._id });
  assert.deepEqual(values.raw.nested.child, { _ref: values.map.child._id });
  assert.equal(JSON.stringify(values).includes("cache"), false);
  const plain = Object.assign(incoming("cache"), { authored: 2 });
  new DictReader().ReadInto(target, { map: { child: plain }, set: [plain] });
  assert.equal(Object.hasOwn(target.map.get("child"), "cache"), false);
  assert.equal(Object.hasOwn([...target.set][0], "cache"), false);
});

test("unary export callbacks keep ordinary values", () => {
  assert.deepEqual([{ x: 1 }, { x: 2 }].map(exportCarbonValue), [{ x: 1 }, { x: 2 }]);
});

for (const kind of ["list", "array"]) {
  test(`dictionary ${kind} retains child type for plain values resource omission`, () => {
    class Child { authored = 1; cache = null; }
    meta.decorateField(Child, "authored", type.int32);
    meta.decorateField(Child, "cache", type.resource("Resource"));
    meta.define(Child, { name: name() });
    class Parent { items = []; pointer = null; }
    meta.decorateField(Parent, "items", type[kind]({ kind: "rootRef", className: Child }));
    meta.decorateField(Parent, "pointer", type.rootRef(Child));
    meta.define(Parent, { name: name() });
    const plain = Object.assign(incoming("cache"), { authored: 2 });
    const target = new Parent();
    target.items = [plain];
    target.pointer = plain;
    const exported = write(target);
    assert.deepEqual(exported.items, [{ authored: 2 }]);
    assert.deepEqual(exported.pointer, {}, "plain rootRef retains existing fieldless-object writer behavior");
    new DictReader().ReadInto(target, { items: [plain] });
    // The row names the item class (VarEntry.edgeType), so each plain item builds a Child; its resource is never read.
    assert.ok(target.items[0] instanceof Child);
    assert.equal(target.items[0].authored, 2);
    assert.equal(target.items[0].cache, null);
    const child = new Child();
    target.items = [child, child];
    const shared = write(target, { refs: true });
    assert.equal(shared.items[1]._ref, shared.items[0]._id);
  });
}

// resourceHandlerMode is read from the class: RESOURCE is the load's result,
// OBJECT carries a LoadObject read, and a class without it is a plain child.
test("a Res is collected by GetResources", () => {
  class Res extends BlueAsyncRes {}
  const resName = name();
  meta.define(Res, { name: resName });
  class Owner { res = null; }
  meta.decorateField(Owner, "res", type.rootRef(resName));
  meta.define(Owner, { name: name() });
  assert.equal(Res.resourceHandlerMode, ResourceHandlerMode.RESOURCE);
  const owner = new Owner();
  owner.res = new Res();
  assert.deepEqual(GetResources(owner, []), [owner.res]);
  assert.deepEqual(GetResources(owner.res, []), [owner.res], "a resource root is collected too");
});

test("a plain class is a child: walked through, never collected", () => {
  class Res extends BlueAsyncRes {}
  const resName = name(), plainName = name();
  meta.define(Res, { name: resName });
  class Plain { res = null; }
  meta.decorateField(Plain, "res", type.rootRef(resName));
  meta.define(Plain, { name: plainName });
  class Owner { plain = null; }
  meta.decorateField(Owner, "plain", type.rootRef(plainName));
  meta.define(Owner, { name: name() });
  assert.equal(Plain.resourceHandlerMode, undefined);
  const owner = new Owner();
  owner.plain = new Plain();
  owner.plain.res = new Res();
  assert.deepEqual(GetResources(owner, []), [owner.plain.res]);
});

test("a CjsLoadingObject is never collected as a resource, and its LoadObject waiter gets the built payload", async t => {
  class Built { value = 0; static from(values) { return Object.assign(new Built(), values); } }
  class Format { static read() { return { value: 7 }; } }
  const previous = blue.resMan;
  const resMan = new BlueResMan({ source: { Read() { return new Uint8Array([1]); } } });
  blue.resMan = resMan;
  // Prepares run only in resMan's per-frame Update, so this test is its frame loop.
  const frame = setInterval(() => resMan.Update(), 1);
  t.after(() => { clearInterval(frame); blue.resMan = previous; });
  resMan.RegisterExtension("handlermode", CjsLoadingObject, { Format, Target: Built });
  assert.equal(resMan.GetExtensionRoute("handlermode").resourceHandlerMode, ResourceHandlerMode.OBJECT);

  const path = "res:/data/one.handlermode";
  const built = await resMan.LoadObject(path);
  assert.equal(built.constructor, Built);
  assert.equal(built.value, 7);

  const carrier = resMan.loadObjectCache.Lookup(getMotherLodeKey(path, ""));
  assert.equal(carrier.constructor, CjsLoadingObject);
  assert.equal((await resMan.Ready(carrier)).value, 7, "the carrier's waiter resolves to the payload, not the carrier");
  assert.equal(resMan.GetResourcePayload(carrier).value, 7);
  assert.deepEqual(GetResources(carrier, []), []);

  class Holder { load = null; }
  meta.decorateField(Holder, "load", type.resource("BlueAsyncRes"));
  meta.define(Holder, { name: name() });
  const holder = new Holder();
  holder.load = carrier;
  assert.deepEqual(GetResources(holder, []), [], "a declared resource slot holding a carrier collects nothing");
});
