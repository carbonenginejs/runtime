import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../src/blue/schema/index.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { CreateAnchorTable } from "../../src/blue/formats/graph/DictReader.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { ReadValues } from "../../src/blue/values.js";

let events = [];
class Child
{
  name = "";
  ready = false;
  Initialize() { this.ready = true; events.push("initialize:" + this.name); }
}
class List extends Array
{
  ReplaceItems(items)
  {
    assert.ok(items.every(item => item.ready));
    events.push("replace:" + this.map(item => item.name).join(","));
    this.length = 0;
    this.push(...items);
  }
}
class Owner
{
  name = "";
  peer = null;
  items = new List();
  OnModified(name) { events.push("modified:" + name); }
}
const field = kind => ({ type: kind, exposure: { macro: "MAP_ATTRIBUTE", flags: 20 }, edit: { persist: true, notify: true } });
CjsSchema.define(Child, { name: "SharedEditChild", fields: { name: field({ kind: "string" }) } });
CjsSchema.be.interface(IInitialize)(Child);
CjsSchema.define(Owner, { name: "SharedEditOwner", fields: {
  name: field({ kind: "string" }),
  peer: field({ kind: "rootRef", className: "SharedEditChild" }),
  items: field({ kind: "list", itemType: "SharedEditChild" })
} });
CjsSchema.be.interface(INotify)(Owner);

for (const entry of ["graph", "schema", "read"])
{
  test(`${entry} shared edits publish live lists after initialization and before notifications`, () =>
  {
    events = [];
    const importContext = CreateAnchorTable(), owner = new Owner();
    const old = new Child(); old.name = "old"; old.ready = true; owner.items.push(old);
    const values = { name: "edited", peer: { _ref: "child" }, items: [{ _ref: "child" }] };
    const options = { importContext };
    if (entry === "graph") CjsGraph.set(owner, values, options);
    else if (entry === "schema") CjsSchema.setValues(owner, values, options);
    else ReadValues(owner, values, options);
    const child = CjsGraph.from(Child, { _id: "child", name: "new" }, options);
    assert.deepEqual(events, []);
    importContext.finalize();
    assert.equal(owner.peer, child);
    assert.equal(owner.items[0], old);
    assert.deepEqual(events, []);
    importContext.initializeCreated();
    assert.deepEqual(events, ["initialize:new", "replace:old", "modified:name", "modified:peer", "modified:items"]);
    assert.equal(owner.items[0], child);
    assert.equal(owner.__state, undefined);
    importContext.initializeCreated();
    assert.equal(events.length, 5);
  });
}

test("shared edits keep per-call notification options and use supplied references", () =>
{
  events = [];
  const importContext = CreateAnchorTable(), child = new Child();
  importContext.register("known", child);
  const quiet = new Owner(), normal = new Owner();
  CjsGraph.set(quiet, { name: "quiet", peer: { _ref: "known" } }, { importContext, skipEvents: true });
  CjsGraph.set(normal, { name: "normal", peer: { _ref: "known" } }, { importContext });
  importContext.finalize();
  importContext.initializeCreated();
  assert.equal(normal.peer, child);
  assert.equal(quiet.peer, child);
  assert.equal(child.ready, false, "a supplied object is not initialized");
  assert.deepEqual(events, ["modified:name", "modified:peer"]);
});

test("a failed shared edit cancels created dependencies and live list publication", () =>
{
  events = [];
  const importContext = CreateAnchorTable(), owner = new Owner();
  CjsGraph.set(owner, { items: [{ name: "new" }], peer: { _ref: "missing" } }, { importContext });
  assert.throws(() => importContext.finalize(), /Unresolved _ref/);
  importContext.initializeCreated();
  assert.deepEqual(events, []);
  assert.equal(owner.items.length, 0);
  CjsGraph.set(owner, { name: "fresh" }, { importContext });
  importContext.finalize();
  importContext.initializeCreated();
  assert.deepEqual(events, ["modified:name"]);
});

test("shared edits report only this call's changes and keep each call's notification policy", () =>
{
  for (const silentFirst of [true, false])
  {
    events = [];
    const importContext = CreateAnchorTable(), owner = new Owner(), child = new Child();
    assert.deepEqual(CjsGraph.set(owner, { name: "first" }, { importContext, skipEvents: silentFirst }), { name: "first" });
    assert.equal(CjsGraph.set(owner, { name: "first" }, { importContext }), false);
    assert.deepEqual(CjsGraph.set(owner, { peer: child }, { importContext, skipEvents: !silentFirst }), { peer: child });
    importContext.finalize();
    importContext.initializeCreated();
    assert.deepEqual(events, [silentFirst ? "modified:peer" : "modified:name"]);
  }
});

test("a later shared list edit supersedes earlier contents and callbacks", () =>
{
  for (const restore of [true, false])
  {
    events = [];
    const importContext = CreateAnchorTable(), owner = new Owner();
    const old = new Child(), first = new Child(), last = new Child();
    for (const item of [old, first, last]) item.ready = true;
    old.name = "old"; owner.items.push(old);
    CjsGraph.set(owner, { items: [first] }, { importContext });
    CjsGraph.set(owner, { items: [restore ? old : last] }, { importContext });
    importContext.finalize();
    importContext.initializeCreated();
    assert.equal(owner.items[0], restore ? old : last);
    assert.deepEqual(events, restore ? [] : ["replace:old", "modified:items"]);
  }
});

test("superseding an unresolved list alias removes its deferred write", () =>
{
  events = [];
  const importContext = CreateAnchorTable(), owner = new Owner();
  CjsGraph.set(owner, { items: [{ _ref: "superseded" }] }, { importContext });
  CjsGraph.set(owner, { items: [] }, { importContext });
  importContext.finalize();
  importContext.initializeCreated();
  assert.deepEqual(events, []);
  assert.equal(owner.items.length, 0);
});

test("shared set returns caller-map references after completion", () =>
{
  events = [];
  const importContext = CreateAnchorTable(), idMap = importContext.byId;
  const owner = new Owner(), child = new Child();
  const changed = CjsGraph.set(owner, { peer: child }, { importContext, idMap });
  importContext.finalize();
  importContext.initializeCreated();
  assert.equal(idMap.get(changed.peer._ref), child);
});

class Inner { copy = new Child(); }
class Outer { name = ""; inner = new Inner(); OnModified(name) { events.push(name); } }
CjsSchema.define(Inner, { name: "SharedEditInner", fields: {
  copy: field({ kind: "root", className: "SharedEditChild" })
} });
CjsSchema.define(Outer, { name: "SharedEditOuter", fields: {
  name: field({ kind: "string" }), inner: field({ kind: "root", className: "SharedEditInner" })
} });
CjsSchema.be.interface(INotify)(Outer);
for (const shared of [false, true]) test(`a settled nested no-op preserves sibling notifications (${shared ? "shared" : "standalone"})`, () =>
{
  events = [];
  const owner = new Outer(), source = new Child();
  const importContext = shared ? CreateAnchorTable() : null;
  const idMap = shared ? importContext.byId : new Map();
  idMap.set("same", source);
  CjsGraph.set(owner, { name: "changed", inner: { copy: { _ref: "same" } } }, { importContext, idMap });
  if (shared) { importContext.finalize(); importContext.initializeCreated(); }
  assert.deepEqual(events, ["name"]);
});

test("later shared structure-list values replace pending copies", () =>
{
  class Rows { rows = []; }
  CjsSchema.define(Rows, { name: "SharedEditRows", fields: {
    rows: field({ kind: "structList", className: "SharedEditChild" })
  } });
  const importContext = CreateAnchorTable(), owner = new Rows(), source = new Child();
  source.name = "stale";
  CjsSchema.setValues(owner, { rows: [{ _ref: "later" }] }, { importContext });
  CjsSchema.setValues(owner, { rows: [{ name: "new" }] }, { importContext });
  importContext.register("later", source);
  importContext.finalize();
  importContext.initializeCreated();
  assert.equal(owner.rows[0].name, "new");
});

for (const graphFirst of [false, true]) test(`mixed-reader list edits keep the latest contents (${graphFirst ? "Graph first" : "legacy first"})`, async () =>
{
  const { DictReader } = await import("../../src/blue/formats/graph/DictReader.js");
  events = [];
  const importContext = CreateAnchorTable(), owner = new Owner();
  const old = new Child(), first = new Child(), last = new Child();
  for (const item of [old, first, last]) item.ready = true;
  owner.items.push(old);
  const graph = values => CjsGraph.set(owner, values, { importContext });
  const legacy = values => new DictReader({ importContext, liveLists: true }).ReadInto(owner, values);
  (graphFirst ? graph : legacy)({ items: [first] });
  (graphFirst ? legacy : graph)({ items: [last] });
  importContext.finalize();
  importContext.initializeCreated();
  assert.equal(owner.items[0], last);
});
