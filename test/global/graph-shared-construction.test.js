import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../src/blue/schema/index.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { CreateAnchorTable, DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import "../../src/blue/values.js";
import { ReadValues } from "../../src/blue/values.js";
import { INotify } from "../../src/blue/exposure/INotify.js";

let events = [];
class Node
{
  name = "";
  peer = null;
  Initialize() { events.push(this.name); }
}
CjsSchema.define(Node, { name: "SharedGraphNode", fields: {
  name: { type: { kind: "string" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } },
  peer: { type: { kind: "rootRef", className: "SharedGraphNode" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
} });
CjsSchema.be.interface(IInitialize)(Node);

for (const schema of [false, true])
{
  const from = (values, options) => schema ? CjsSchema.from("SharedGraphNode", values, options) : CjsGraph.from(Node, values, options);
  test(`${schema ? "schema" : "graph"} shared construction defers references and initialization across calls`, () =>
  {
    events = [];
    const importContext = CreateAnchorTable(), allocations = [];
    const register = importContext.registerCreated;
    importContext.registerCreated = (object, complete) => { allocations.push(object); register(object, complete); };
    const first = from({ name: "first", peer: { _ref: "later" } }, { importContext });
    const later = from({ _id: "later", name: "later" }, { importContext });
    assert.deepEqual(allocations, [first, later]);
    assert.deepEqual(events, []);
    importContext.finalize();
    assert.equal(first.peer, later);
    assert.deepEqual(events, []);
    importContext.initializeCreated();
    assert.deepEqual(events, ["later", "first"]);
    importContext.initializeCreated();
    assert.deepEqual(events, ["later", "first"]);
  });

  test(`${schema ? "schema" : "graph"} shared construction retains allocations on partial failure and cancels completion`, () =>
  {
    events = [];
    const importContext = CreateAnchorTable(), allocations = [];
    const register = importContext.registerCreated;
    importContext.registerCreated = (object, complete) => { allocations.push(object); register(object, complete); };
    assert.throws(() => from({ name: "root", peer: { name: "child" }, invalid: 1 }, { importContext }), /Unknown graph member/);
    assert.equal(allocations.length, 2);
    assert.equal(allocations[0].peer, allocations[1]);
    importContext.finalize();
    importContext.initializeCreated();
    assert.deepEqual(events, []);
  });
}

test("shared Graph and dictionary calls use the same anchors and keep per-call initialization options", () =>
{
  events = [];
  const importContext = CreateAnchorTable();
  const first = CjsGraph.from(Node, { name: "quiet", peer: { _ref: "legacy" } }, { importContext, initialize: false });
  const legacy = new DictReader({ importContext }).CreateObject({ _id: "legacy", name: "legacy", peer: { _ref: "graph" } }, Node);
  const last = CjsGraph.from(Node, { _id: "graph", name: "graph" }, { importContext });
  importContext.finalize();
  assert.equal(first.peer, legacy);
  assert.equal(legacy.peer, last);
  importContext.initializeCreated();
  assert.deepEqual(events, ["graph", "legacy"]);
});

test("unresolved shared Graph aliases cancel completion and the context can construct again", () =>
{
  events = [];
  const importContext = CreateAnchorTable();
  CjsGraph.from(Node, { name: "failed", peer: { _ref: "missing" } }, { importContext });
  assert.throws(() => importContext.finalize(), /Unresolved _ref/);
  importContext.initializeCreated();
  assert.deepEqual(events, []);
  CjsGraph.from(Node, { name: "fresh" }, { importContext });
  importContext.finalize();
  importContext.initializeCreated();
  assert.deepEqual(events, ["fresh"]);
});

test("cross-call embedded chains read staged source lists and retain fill-call initialization policy", () =>
{
  class List extends Array
  {
    ReplaceItems(items) { events.push("list"); this.length = 0; this.push(...items); }
  }
  class Bag { items = new List(); }
  class Owner { copy = new Bag(); }
  CjsSchema.define(Bag, { name: "SharedGraphBag", fields: {
    items: { type: { kind: "list", itemType: "SharedGraphNode" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
  } });
  CjsSchema.define(Owner, { name: "SharedGraphBagOwner", fields: {
    copy: { type: { kind: "root", className: "SharedGraphBag" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
  } });
  const importContext = CreateAnchorTable();
  events = [];
  const first = CjsGraph.from(Owner, { copy: { _id: "first", _ref: "middle" } }, { importContext });
  const middle = CjsGraph.from(Owner, { copy: { _id: "middle", _ref: "source" } }, { importContext, initialize: false });
  const source = CjsGraph.from(Bag, { _id: "source", items: [{ _ref: "leaf" }] }, { importContext });
  const state = importContext._graphOperation;
  CjsGraph.from(Node, { _id: "leaf", name: "leaf" }, { importContext });
  assert.equal(importContext._graphOperation, state, "one operation state across calls");
  assert.equal(importContext.hasListEdits(), true);
  assert.deepEqual(events, []);
  importContext.finalize();
  for (const bag of [first.copy, middle.copy, source]) assert.deepEqual(Array.from(bag.items, item => item.name), ["leaf"]);
  assert.deepEqual(events, ["list", "list", "list"], "creation-list loads precede initialization");
  importContext.initializeCreated();
  assert.deepEqual(events, ["list", "list", "list", "leaf", "leaf"], "quiet embedded fill does not initialize its copied child");
  assert.equal(importContext._graphOperation, null);
});

test("legacy values notifications wait for pending Graph lists and created dependencies", () =>
{
  class List extends Array
  {
    ReplaceItems(items) { events.push("list"); this.length = 0; this.push(...items); }
  }
  class Bag { items = new List(); }
  class Live { value = ""; OnModified() { events.push("modified"); return true; } }
  CjsSchema.define(Bag, { name: "SharedGraphNotifyBag", fields: {
    items: { type: { kind: "list", itemType: "SharedGraphNode" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
  } });
  CjsSchema.define(Live, { name: "SharedGraphNotifyLive", fields: {
    value: { type: { kind: "string" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 20 }, edit: { persist: true, notify: true } }
  } });
  CjsSchema.be.interface(INotify)(Live);
  const importContext = CreateAnchorTable();
  events = [];
  CjsGraph.from(Bag, { items: [{ name: "child" }] }, { importContext });
  ReadValues(new Live(), { value: "changed" }, { importContext });
  assert.deepEqual(events, []);
  importContext.finalize();
  assert.deepEqual(events, ["list"]);
  importContext.initializeCreated();
  assert.deepEqual(events, ["list", "child", "modified"]);
});

test("construction owns described references but borrows supplied instances; updates retain held references", () =>
{
  class Owner { peer = new Node(); }
  CjsSchema.define(Owner, { name: "SharedGraphDefaultOwner", fields: {
    peer: { type: { kind: "rootRef", className: "SharedGraphNode" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
  } });
  const importContext = CreateAnchorTable(), allocations = [], defaults = [];
  const register = importContext.registerCreated;
  importContext.registerCreated = (object, complete) => {
    allocations.push(object);
    if (object instanceof Owner) defaults.push(object.peer);
    register(object, complete);
  };
  const owner = CjsGraph.from(Owner, { peer: { name: "described" } }, { importContext });
  assert.notEqual(owner.peer, defaults[0]);
  assert.deepEqual(allocations, [owner, owner.peer]);
  const supplied = new Node();
  importContext.register("supplied", supplied);
  const borrowed = CjsGraph.from(Owner, { peer: { _ref: "supplied" } }, { importContext });
  assert.equal(borrowed.peer, supplied);
  assert.equal(allocations.includes(supplied), false);
  importContext.finalize();
  importContext.initializeCreated();
  const held = owner.peer;
  CjsGraph.set(owner, { peer: { name: "updated" } });
  assert.equal(owner.peer, held);
  assert.equal(held.name, "updated");
});
class Rows { rows = []; }
CjsSchema.define(Rows, { name: "SharedGraphRows", fields: {
  rows: { type: { kind: "structList", className: "SharedGraphNode" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
} });
class Embedded { child = new Node(); }
CjsSchema.define(Embedded, { name: "SharedGraphEmbedded", fields: {
  child: { type: { kind: "root", className: "SharedGraphNode" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
} });

test("legacy structure rows copy Graph sources after forward references settle", () =>
{
  const importContext = CreateAnchorTable();
  CjsGraph.from(Node, {}, { importContext, allowedOrigins: [] });
  const rows = new Rows();
  new DictReader({ importContext, liveLists: true }).ReadInto(rows, { rows: [{ _ref: "source" }] });
  CjsGraph.from(Node, { _id: "source", name: "source", peer: { _ref: "leaf" } }, { importContext });
  CjsGraph.from(Node, { _id: "leaf", name: "leaf" }, { importContext });
  importContext.finalize();
  assert.equal(rows.rows[0].peer.name, "leaf");
  importContext.initializeCreated();
});

test("Graph embedded copies wait for legacy row copies in the same context", () =>
{
  const importContext = CreateAnchorTable();
  CjsGraph.from(Node, {}, { importContext, allowedOrigins: [] });
  const rows = new Rows();
  rows.rows.push(new Node());
  importContext.register("row", rows.rows[0]);
  const embedded = CjsGraph.from(Embedded, { child: { _ref: "row" } }, { importContext });
  new DictReader({ importContext, liveLists: true }).ReadInto(rows, { rows: [{ _ref: "source" }] });
  CjsGraph.from(Node, { _id: "source", name: "source", peer: { _ref: "leaf" } }, { importContext });
  CjsGraph.from(Node, { _id: "leaf", name: "leaf" }, { importContext });
  importContext.finalize();
  assert.equal(embedded.child.name, "source");
  assert.equal(embedded.child.peer.name, "leaf");
  assert.notEqual(embedded.child, rows.rows[0]);
  importContext.initializeCreated();
});

test("a deferred legacy error cancels both readers' completion callbacks", () =>
{
  const importContext = CreateAnchorTable();
  events = [];
  new DictReader({ importContext }).CreateObject({ name: "legacy" }, Node);
  CjsGraph.from(Node, { name: "graph" }, { importContext });
  importContext.register("invalid", {});
  new DictReader({ importContext, liveLists: true }).ReadInto(new Rows(), { rows: [{ _ref: "invalid" }] });
  assert.throws(() => importContext.finalize(), /requires SharedGraphNode/);
  assert.equal(importContext._graphOperation, null);
  assert.equal(importContext.hasListEdits(), false);
  importContext.initializeCreated();
  assert.deepEqual(events, []);
  CjsGraph.from(Node, { name: "fresh" }, { importContext });
  importContext.finalize();
  importContext.initializeCreated();
  assert.deepEqual(events, ["fresh"]);
});
