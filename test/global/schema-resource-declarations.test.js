import test from "node:test";
import assert from "node:assert/strict";
import { meta, type, be } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { DictWriter } from "../../src/blue/formats/graph/DictWriter.js";
import { BlueAsyncRes } from "../../src/blue/resman/BlueAsyncRes.js";
import { CjsFormat } from "../../src/resource/format/CjsFormat.js";
import { exportCarbonValue } from "../../src/blue/schema/types/carbonTypes.js";
import { GetResources } from "../../src/blue/getResources.js";
import { blue, BlueResMan, CjsLoadingObject, getMotherLodeKey } from "../../src/blue/index.js";
import { ResourceHandlerMode } from "../../src/global/consts/resourceHandlerMode.js";
import { GraphMemberFlags } from "../../src/global/blueexposure/graphTypes.js";
const { memberRows, propertyRows, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);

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
test("a property row on the class's own accessor does not take a base field's resource marker", () => {
  class Base { cache = null; }
  meta.decorateField(Base, "cache", type.resource("Resource"));
  meta.define(Base, { name: name() });
  class Property extends Base { get cache() { return null; } }
  meta.define(Property, { name: name(), members: [ [ meta.PROP_RO, "cache" ] ] });
  assert.equal(runtimeOnly(propertyRows(Property)[0]), false);
  assert.equal(runtimeOnly(memberRows(Base)[0]), true);
});

test("unary export callbacks keep ordinary values", () => {
  assert.deepEqual([{ x: 1 }, { x: 2 }].map(exportCarbonValue), [{ x: 1 }, { x: 2 }]);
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
  CjsFormat.register(Format, "ResourceDeclarationFixtureFormat");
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
