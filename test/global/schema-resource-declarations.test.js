import test from "node:test";
import assert from "node:assert/strict";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";

import { BlueAsyncRes } from "../../npm/dist/blue/resman/BlueAsyncRes.js";
import { blue, BlueResMan, CjsLoadingObject, getMotherLodeKey } from "../../npm/dist/blue/index.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
const { memberRows, propertyRows, rowsOf } = classRows(ClassInfo);

let sequence = 0;
const name = () => `ResourceDeclaration${++sequence}`;
const poison = () => { throw new Error("resource evaluated"); };
const incoming = key => Object.defineProperty({}, key, { enumerable: true, get: poison });
/** A default instance's values. */
const defaults = Constructor => blue.classes.graph.GetValues(new Constructor());
const persists = row => (row.editFlags & EDITFLAGS.PERSIST) !== 0;

test("resource decorator preserves the canonical rootRef fact", () => {
  class Resource {}
  class Owner { cache = null; }
  meta.decorateField(Owner, "cache", type.resource(Resource));
  meta.define(Owner, { name: name() });
  const field = memberRows(Owner).find(field => field.name === "cache");
  assert.equal(field.edgeKind, "ref");
  assert.equal(persists(field), false, "a resource's row does not persist");
});

// A property's flags are derived from its accessors and persisted.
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

// The explicit-declaration and indexed-slot parts went with the define tables (classinfo 5e P3): a row's facts are its
// member's own declaration, so nothing is merged from a base to cross.
test("a property row on the class's own accessor takes its accessor's flags, not a base field's", () => {
  class Base { cache = null; }
  meta.decorateField(Base, "cache", type.resource("Resource"));
  meta.define(Base, { name: name() });
  class Property extends Base { get cache() { return null; } }
  meta.define(Property, { name: name(), members: [ [ meta.PROP_RO, "cache" ] ] });
  assert.equal(propertyRows(Property)[0].editFlags, EDITFLAGS.READ);
  assert.equal(memberRows(Base)[0].editFlags, EDITFLAGS.NONE);
});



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
  assert.deepEqual(blue.traversal.GetResources(owner, []), [owner.res]);
  assert.deepEqual(blue.traversal.GetResources(owner.res, []), [owner.res], "a resource root is collected too");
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
  assert.deepEqual(blue.traversal.GetResources(owner, []), [owner.plain.res]);
});

test("a CjsLoadingObject is never collected as a resource, and its LoadObject waiter gets the built payload", async t => {
  class Built { value = 7; }
  const previous = blue.resMan;
  const resMan = new BlueResMan({ source: { Read() { return new Uint8Array([1]); } } });
  blue.resMan = resMan;
  // Prepares run only in resMan's per-frame Update, so this test is its frame loop.
  const frame = setInterval(() => resMan.Update(), 1);
  t.after(() => { clearInterval(frame); blue.resMan = previous; });
  CjsLoadingObject.registerObjectBuilder("handlermode", () => ({ CreateObject() { return new Built(); } }));

  const path = "res:/data/one.handlermode";
  const loading = resMan.LoadObject(path);
  // While the file is read, the cache entry is the loading object.
  const carrier = resMan.loadObjectCache.Lookup(getMotherLodeKey(path, ""));
  assert.equal(carrier.constructor, CjsLoadingObject);
  const payload = await resMan.Ready(carrier);
  assert.equal(typeof payload.CreateObject, "function", "the carrier's waiter resolves to the payload, the builder, not the carrier");
  const built = await loading;
  assert.equal(built.constructor, Built);
  assert.equal(built.value, 7);
  assert.equal(resMan.loadObjectCache.Lookup(getMotherLodeKey(path, "")), payload, "once read, the builder takes the loading object's place");
  assert.deepEqual(blue.traversal.GetResources(carrier, []), []);

  class Holder { load = null; }
  meta.decorateField(Holder, "load", type.resource("BlueAsyncRes"));
  meta.define(Holder, { name: name() });
  const holder = new Holder();
  holder.load = carrier;
  assert.deepEqual(blue.traversal.GetResources(holder, []), [], "a declared resource slot holding a carrier collects nothing");
});
