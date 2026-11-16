import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { DictWriter } from "../../src/blue/formats/graph/DictWriter.js";
import { BlueAsyncRes } from "../../src/blue/resman/BlueAsyncRes.js";
import { exportCarbonValue } from "../../src/blue/schema/types/carbonTypes.js";
import { GetResources } from "../../src/blue/getResources.js";
import { blue, BlueResMan, CjsLoadingObject, getMotherLodeKey } from "../../src/blue/index.js";
import { ResourceHandlerMode } from "../../src/global/consts/resourceHandlerMode.js";
const be = CjsSchema.exposure;

let sequence = 0;
const name = () => `ResourceDeclaration${++sequence}`;
const poison = () => { throw new Error("resource evaluated"); };
const incoming = key => Object.defineProperty({}, key, { enumerable: true, get: poison });
const write = (target, options = {}) => new DictWriter().WriteObject(target, {}, options);

test("resource decorator preserves the canonical rootRef fact", () => {
  class Resource {}
  class Owner { cache = null; }
  CjsSchema.define(Owner, { name: name(), fields: { cache: type.resource(Resource) } });
  const field = CjsSchema.getSchema(Owner).members.find(field => field.name === "cache");
  assert.deepEqual(field.type, { kind: "rootRef", className: Resource, runtimeOnly: true });
});

// A property's flags are derived from its accessors and persisted (decision 2026-10-18).
for (const persisted of [false, true]) {
  test(`resource exclusions precede property flags, persisted ${persisted}`, () => {
    class Owner { path = "path"; get cache() { return poison(); } set cache(_) { poison(); } }
    CjsSchema.define(Owner, { name: name(), fields: {
      cache: { type: { kind: "rootRef", className: "Resource", runtimeOnly: true }, property: { persisted } },
      path: type.string
    } });
    const target = new Owner();
    for (const options of [{}, { persistOnly: true }, { roundTrip: true }, { defaults: true }]) {
      assert.equal(Object.hasOwn(write(target, options), "cache"), false);
      assert.equal(Object.hasOwn(CjsSchema.getValuesFromSchema(target, {}, options), "cache"), false);
    }
    assert.equal(new DictReader().ReadInto(target, incoming("cache")).size, 0);
    assert.equal(CjsSchema.setValuesFromSchema(target, incoming("cache")).size, 0);
    assert.equal(Object.hasOwn(CjsSchema.getDefaults(Owner), "cache"), false);
    assert.deepEqual(CjsSchema.applyDefaults({ _type: CjsSchema.getClassName(Owner), ...incomingSafe() }),
      { _type: CjsSchema.getClassName(Owner), path: "path" });
    function incomingSafe() { return { cache: { _type: "NeverConstruct", _id: "ignored" } }; }
    const values = incoming("cache");
    values._type = CjsSchema.getClassName(Owner);
    assert.equal(Object.hasOwn(CjsSchema.applyDefaults(values), "cache"), false);
  });
}

test("selected resource claims its exposed name before reading input", () => {
  class Base { old = 1; }
  CjsSchema.define(Base, { name: name(), members: [{ name: "cache", key: "old", type: { kind: "int32" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }] });
  class Owner extends Base { cache = null; real = 2; }
  CjsSchema.define(Owner, { name: name(), members: [
    { name: "cache", key: "cache", type: { kind: "rootRef", runtimeOnly: true }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } },
    { name: "real", key: "real", type: { kind: "int32" } }
  ] });
  const target = new Owner();
  const values = incoming("cache");
  values.real = 3;
  new DictReader().ReadInto(target, values);
  assert.equal(target.real, 3);
  assert.equal(target.old, 1);
  assert.deepEqual(write(target), { real: 3 });
  values._type = CjsSchema.getClassName(Owner);
  assert.equal(Object.hasOwn(CjsSchema.applyDefaults(values), "cache"), false);
});

test("stateless recursive output excludes child resources in objects and collections", () => {
  class Child { label = "child"; get cache() { return poison(); } }
  CjsSchema.define(Child, { name: name(), fields: { label: type.string, cache: [meta.mapPropertyReadOnly(), type.resource("Resource")] } });
  const child = new Child();
  Object.defineProperty(child, "cache", { enumerable: true, get: poison });
  class Parent { child = child; array = [child]; map = new Map([["child", child]]); set = new Set([child]); }
  CjsSchema.define(Parent, { name: name(), fields: {
    child: type.rootRef(Child), array: type.array({ kind: "rootRef", className: Child }),
    map: { type: { kind: "map", valueType: { kind: "rootRef", className: Child } } },
    set: { type: { kind: "set", itemType: { kind: "rootRef", className: Child } } }
  } });
  assert.deepEqual(CjsSchema.getValuesFromSchema(new Parent()), {
    child: { label: "child" }, array: [{ label: "child" }], map: { child: { label: "child" } }, set: [{ label: "child" }]
  });
  const values = incoming("cache");
  values.label = "new";
  const parent = new Parent();
  CjsSchema.setValuesFromSchema(parent, { child: values, array: [values], map: new Map([["child", values]]), set: new Set([values]) });
  assert.equal(Object.hasOwn(parent.child, "cache"), false);
  assert.equal(Object.hasOwn(parent.array[0], "cache"), false);
  assert.equal(Object.hasOwn(parent.map.get("child"), "cache"), false);
  assert.equal(Object.hasOwn([...parent.set][0], "cache"), false);
  parent.child = values;
  parent.array = [values];
  assert.equal(Object.hasOwn(CjsSchema.getValuesFromSchema(parent).child, "cache"), false);
  assert.equal(Object.hasOwn(CjsSchema.getValuesFromSchema(parent).array[0], "cache"), false);
  CjsSchema.setValuesFromSchema(parent, { child });
  assert.equal(parent.child, child, "ordinary live reference identity remains intact");
  CjsSchema.setValuesFromSchema(parent, { map: { child: values } });
  assert.equal(Object.hasOwn(parent.map.get("child"), "cache"), false);
  parent.map = { child: values };
  assert.equal(Object.hasOwn(CjsSchema.getValuesFromSchema(parent).map.child, "cache"), false);
});

test("model, composed and resource-owned values routes omit caches", () => {
  for (const Base of [class {}, BlueAsyncRes]) {
    class Owner extends Base { cache = { loaded: true }; authored = 1; }
    CjsSchema.define(Owner, { name: name(), fields: { cache: [type.resource("Resource"), be.mapAttribute(be.PERSIST)], authored: type.int32 } });
    CjsSchema.meta.values(Owner, { kind: "class" });
    const target = new Owner();
    const cache = target.cache;
    target.SetValues(incoming("cache"));
    assert.equal(target.cache, cache);
    assert.equal(Object.hasOwn(target.GetValues(), "cache"), false);
  }
});

test("defaults never snapshot a Stage-3 resource field's payload", () => {
  const metadata = Object.create(null);
  type.resource("Resource")(undefined, { kind: "field", name: "cache", metadata, addInitializer() {} });
  class Owner { constructor() { this.cache = incoming("loaded"); } }
  meta.define({ name: name() })(Owner, { kind: "class", metadata });
  new Owner();
  assert.deepEqual(CjsSchema.getDefaults(Owner), { _type: CjsSchema.getClassName(Owner) });
});

test("default snapshots exclude typed plain child resource getters", () => {
  class Child { cache = null; authored = 2; }
  CjsSchema.define(Child, { name: name(), fields: { cache: type.resource("Resource"), authored: type.int32 } });
  class Parent { child = Object.assign(incoming("cache"), { authored: 9 }); }
  CjsSchema.define(Parent, { name: name(), fields: { child: type.rootRef(Child) } });
  assert.deepEqual(CjsSchema.getDefaults(Parent).child, { authored: 9 });
});

test("defaults never snapshot mapped Stage-3 resource storage", () => {
  const metadata = Object.create(null);
  const context = { kind: "field", name: "_cache", metadata, addInitializer() {} };
  type.resource("Resource")(undefined, context);
  CjsSchema.meta.mapAttribute(meta.NONE, "cache")(undefined, context);
  class Owner { constructor() { this._cache = incoming("loaded"); } }
  meta.define({ name: name() })(Owner, { kind: "class", metadata });
  new Owner();
  assert.deepEqual(CjsSchema.getDefaults(Owner), { _type: CjsSchema.getClassName(Owner) });
});

test("derived ordinary type replaces resource marker while a row mapping the inherited member retains it", () => {
  class Base { cache = null; }
  CjsSchema.define(Base, { name: name(), fields: { cache: type.resource("Resource") } });
  class Ordinary extends Base {}
  CjsSchema.define(Ordinary, { name: name(), fields: { cache: type.rootRef("Resource") } });
  assert.equal(CjsSchema.getSchema(Ordinary).fields.find(field => field.name === "cache").type.runtimeOnly, undefined);
  assert.ok(Object.hasOwn(CjsSchema.getValuesFromSchema(new Ordinary()), "cache"));
  class StillResource extends Base {}
  meta.mapAttribute(meta.PERSIST, "cache")(StillResource, { kind: "class" });
  CjsSchema.define(StillResource, { name: name() });
  assert.equal(Object.hasOwn(CjsSchema.getValuesFromSchema(new StillResource()), "cache"), false);
  assert.equal(CjsSchema.getSchema(StillResource).members[0].type.runtimeOnly, true);
  assert.equal(new DictReader().ReadInto(new StillResource(), incoming("cache")).size, 0);
  const resource = new StillResource();
  Object.defineProperty(resource, "cache", { get: poison });
  assert.equal(Object.hasOwn(write(resource), "cache"), false);
  assert.equal(Object.hasOwn(CjsSchema.getDefaults(StillResource), "cache"), false);
  const traversed = new StillResource();
  traversed.cache = new BlueAsyncRes();
  assert.deepEqual(GetResources(traversed, []), [traversed.cache]);
});

test("metadata-only type inheritance never crosses roles, slots or explicit declarations", () => {
  class Base { cache = null; }
  CjsSchema.define(Base, { name: name(), fields: { cache: type.resource("Resource") } });
  class Property extends Base { get cache() { return null; } }
  CjsSchema.define(Property, { name: name(), fields: { cache: meta.mapPropertyReadOnly() } });
  assert.equal(CjsSchema.getSchema(Property).properties[0].type, undefined);
  class Explicit extends Base {}
  CjsSchema.define(Explicit, { name: name(), members: [{ name: "cache", key: "cache", exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }] });
  assert.equal(CjsSchema.getSchema(Explicit).members[0].type, undefined);
  class IndexedBase { slots = [null, null]; }
  CjsSchema.define(IndexedBase, { name: name(), fields: { slots: {
    declaration: { name: "cache", index: 0 }, type: { kind: "rootRef", runtimeOnly: true }
  } } });
  class Indexed extends IndexedBase {}
  CjsSchema.define(Indexed, { name: name(), fields: { slots: { declaration: { name: "other", index: 1 }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } } } });
  assert.equal(CjsSchema.getSchema(Indexed).members[0].type, undefined);
  assert.equal(CjsSchema.getSchema(Base).members[0].type.runtimeOnly, true);
});

test("ordinary raw getter and opaque source carrier semantics remain unchanged", () => {
  class Owner { payload = null; }
  CjsSchema.define(Owner, { name: name(), fields: { payload: type.rawStruct("Payload") } });
  let calls = 0;
  const value = Object.defineProperty({}, "count", { enumerable: true, get() { return ++calls; } });
  const target = new Owner();
  CjsSchema.setValuesFromSchema(target, { payload: value });
  assert.equal(calls, 1);
  assert.equal(target.payload.count, 1);
  const carrier = Object.assign(incoming("loaded"), { _sourceClassName: "Opaque" });
  CjsSchema.setValuesFromSchema(target, { payload: carrier });
  assert.equal(target.payload, carrier);
});

test("dictionary collection routes filter nested resource state", () => {
  class Child { authored = 1; get cache() { return poison(); } }
  CjsSchema.define(Child, { name: name(), fields: { authored: type.int32, cache: [meta.mapPropertyReadOnly(), type.resource("Resource")] } });
  const child = new Child();
  Object.defineProperty(child, "cache", { enumerable: true, get: poison });
  class Parent { map = new Map([["child", child]]); set = new Set([child]); raw = { nested: new Map([["child", child]]) }; }
  CjsSchema.define(Parent, { name: name(), fields: {
    map: { type: { kind: "map", valueType: { kind: "rootRef", className: Child } } },
    set: { type: { kind: "set", itemType: { kind: "rootRef", className: Child } } },
    raw: type.rawStruct("Raw")
  } });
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

test("resource filtering preserves ordinary coercion, collection identity and unary export callbacks", () => {
  class Owner { set = null; pointer = null; scalar = 0; }
  CjsSchema.define(Owner, { name: name(), fields: {
    set: { type: { kind: "set", itemType: "unknown" } }, pointer: type.rootRef(), scalar: type.int32
  } });
  const target = new Owner();
  const item = { values: [1] };
  CjsSchema.setValuesFromSchema(target, { set: new Set([item]) });
  assert.equal([...target.set][0], item);
  const cyclic = new Set(); cyclic.add(cyclic);
  CjsSchema.setValuesFromSchema(target, { set: cyclic });
  assert.ok(target.set.has(cyclic));
  const map = new Map([["x", 1]]);
  CjsSchema.setValuesFromSchema(target, { pointer: map });
  assert.equal(target.pointer, map);
  const scalar = incoming("unrelated"); scalar.valueOf = () => 7;
  CjsSchema.setValuesFromSchema(target, { scalar });
  assert.equal(target.scalar, 7);
  assert.deepEqual([{ x: 1 }, { x: 2 }].map(exportCarbonValue), [{ x: 1 }, { x: 2 }]);
});

for (const kind of ["list", "array"]) {
  test(`dictionary ${kind} retains child type for plain values resource omission`, () => {
    class Child { authored = 1; cache = null; }
    CjsSchema.define(Child, { name: name(), fields: { authored: type.int32, cache: type.resource("Resource") } });
    class Parent { items = []; pointer = null; }
    CjsSchema.define(Parent, { name: name(), fields: {
      items: { type: { kind, itemType: { kind: "rootRef", className: Child } } }, pointer: type.rootRef(Child)
    } });
    const plain = Object.assign(incoming("cache"), { authored: 2 });
    const target = new Parent();
    target.items = [plain];
    target.pointer = plain;
    const exported = write(target);
    assert.deepEqual(exported.items, [{ authored: 2 }]);
    assert.deepEqual(exported.pointer, {}, "plain rootRef retains existing fieldless-object writer behavior");
    new DictReader().ReadInto(target, { items: [plain] });
    assert.equal(target.items[0].authored, 2);
    assert.equal(Object.hasOwn(target.items[0], "cache"), false);
    const child = new Child();
    target.items = [child, child];
    const shared = write(target, { refs: true });
    assert.equal(shared.items[1]._ref, shared.items[0]._id);
  });
}

// resourceHandlerMode is read from the class: RESOURCE is the load's result,
// OBJECT carries a LoadObject read, and a class without it is a plain child.
test("a Res is collected by GetResources and lands in the schema's resources bucket", () => {
  class Res extends BlueAsyncRes {}
  const resName = name();
  CjsSchema.define(Res, { name: resName });
  class Owner { res = null; }
  CjsSchema.define(Owner, { name: name(), fields: { res: type.rootRef(resName) } });
  assert.equal(Res.resourceHandlerMode, ResourceHandlerMode.RESOURCE);
  const schema = CjsSchema.getSchema(Owner);
  assert.deepEqual(schema.resources.map(field => field.name), ["res"]);
  assert.deepEqual(schema.children, []);
  const owner = new Owner();
  owner.res = new Res();
  assert.deepEqual(GetResources(owner, []), [owner.res]);
  assert.deepEqual(GetResources(owner.res, []), [owner.res], "a resource root is collected too");
});

test("a plain class is a child: walked through, never collected", () => {
  class Res extends BlueAsyncRes {}
  const resName = name(), plainName = name();
  CjsSchema.define(Res, { name: resName });
  class Plain { res = null; }
  CjsSchema.define(Plain, { name: plainName, fields: { res: type.rootRef(resName) } });
  class Owner { plain = null; }
  CjsSchema.define(Owner, { name: name(), fields: { plain: type.rootRef(plainName) } });
  assert.equal(Plain.resourceHandlerMode, undefined);
  const schema = CjsSchema.getSchema(Owner);
  assert.deepEqual(schema.children.map(field => field.name), ["plain"]);
  assert.deepEqual(schema.resources, []);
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
  CjsSchema.define(Holder, { name: name(), fields: { load: type.resource("BlueAsyncRes") } });
  assert.deepEqual(CjsSchema.getSchema(Holder).resources.map(field => field.name), ["load"]);
  const holder = new Holder();
  holder.load = carrier;
  assert.deepEqual(GetResources(holder, []), [], "a declared resource slot holding a carrier collects nothing");
});
