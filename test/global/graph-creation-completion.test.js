import assert from "node:assert/strict";
import test from "node:test";
import { CjsGraph, ClassInfo } from "../../src/global/graph/index.js";

let events = [];
class Node
{
  name = "";
  peer = null;
  ready = false;
  Initialize()
  {
    events.push(this.name);
    if (this.name === "first") assert.equal(this.peer.ready, true, "dependency initialized first");
    this.ready = true;
  }
}
class Owner { items = []; }
CjsGraph.define(Node, { name: "CompletionOrderNode", initialize: true, members: [
  { name: "name", type: "string" },
  { name: "peer", type: "rootRef", edge: { kind: "ref", type: Node } }
] });
CjsGraph.define(Owner, { name: "CompletionOrderOwner", members: [
  { name: "items", type: "list", edge: { kind: "ref", collection: true, type: Node } }
] });
const options = { allowedOrigins: ClassInfo.typedOrigins };

test("independent object fields retain population order", () =>
{
  class Fields { first = null; second = null; }
  CjsGraph.define(Fields, { name: "CompletionFields", members: [
    { name: "first", type: "rootRef", edge: { kind: "ref", type: Node } },
    { name: "second", type: "rootRef", edge: { kind: "ref", type: Node } }
  ] });
  events = [];
  CjsGraph.from(Fields, { second: { name: "second" }, first: { name: "other" } }, options);
  assert.deepEqual(events, ["second", "other"]);
});

test("creation follows a borrowed canonical IList's private storage", async () =>
{
  const { CjsSchema } = await import("../../src/blue/schema/CjsSchema.js");
  const { IList } = await import("../../src/blue/exposure/IList.js");
  await import("../../src/blue/exposure/BlueClasses.js");
  class Storage extends IList
  {
    #items;
    constructor(items = []) { super(); this.#items = items; }
    GetSize() { return this.#items.length; }
    GetAt(index) { return this.#items[index]; }
  }
  CjsSchema.exposure.mapInterface(IList)(Storage);
  CjsSchema.exposure.define("CompletionStorage")(Storage);
  const later = new Node(), borrowed = new Storage([later]);
  class User
  {
    link = null;
    Initialize() { assert.equal(this.link.GetAt(0).ready, true); events.push("user"); }
  }
  class Root { user = null; later = later; }
  CjsGraph.define(User, { name: "CompletionListUser", initialize: true, members: [
    { name: "link", type: "rootRef", edge: { kind: "ref" } }
  ] });
  CjsGraph.define(Root, { name: "CompletionListRoot", members: [
    { name: "user", type: "rootRef", edge: { kind: "ref", type: User } },
    { name: "later", type: "root", edge: { kind: "embed", type: Node } }
  ] });
  events = [];
  CjsGraph.from(Root, { user: { link: borrowed }, later: { name: "later" } }, options);
  assert.deepEqual(events, ["later", "user"]);
});

test("creation initializes forward dependencies before their users without reversing independent siblings", () =>
{
  events = [];
  const owner = CjsGraph.from(Owner, { items: [
    { name: "independent" }, { name: "first", peer: { _ref: "later" } },
    { name: "later", _id: "later" }, { name: "last" }
  ] }, options);
  assert.equal(owner.items[1].peer, owner.items[2]);
  assert.deepEqual(events, ["independent", "later", "first", "last"]);
});

test("creation crosses borrowed dependencies without initializing them or reading untouched getters", () =>
{
  class Borrowed
  {
    child = null;
    get untouched() { assert.fail("unpopulated property read"); }
  }
  CjsGraph.define(Borrowed, { name: "CompletionBorrowed", members: [
    { name: "child", type: "rootRef", edge: { kind: "ref", type: Node } },
    { name: "untouched", type: "rootRef", role: "property", edge: { kind: "ref", type: Node } }
  ] });
  class User
  {
    link = null;
    Initialize() { assert.equal(this.link.child.ready, true); events.push("user"); }
  }
  class Root { user = null; later = null; }
  CjsGraph.define(User, { name: "CompletionUser", initialize: true, members: [
    { name: "link", type: "rootRef", edge: { kind: "ref", type: Borrowed } }
  ] });
  CjsGraph.define(Root, { name: "CompletionRoot", members: [
    { name: "user", type: "rootRef", edge: { kind: "ref", type: User } },
    { name: "later", type: "root", edge: { kind: "embed", type: Node } }
  ] });
  const borrowed = new Borrowed();
  // The borrowed dependency is populated by another member of the same creation.
  const later = new Node();
  borrowed.child = later;
  class SeededRoot extends Root { later = later; }
  CjsGraph.define(SeededRoot, { name: "CompletionSeededRoot", chainTo: "CompletionRoot", members: [] });
  events = [];
  const root = CjsGraph.from(SeededRoot, { user: { link: borrowed }, later: { name: "later" } }, options);
  assert.equal(root.user.link, borrowed);
  assert.deepEqual(events, ["later", "user"]);
});

test("creation completes cyclic and repeated references once, and honors initialization suppression", () =>
{
  const values = { items: [
    { name: "a", _id: "a", peer: { _ref: "b" } },
    { name: "b", _id: "b", peer: { _ref: "a" } }, { _ref: "a" }
  ] };
  events = [];
  const root = CjsGraph.from(Owner, values, options);
  assert.equal(root.items[0], root.items[2]);
  assert.equal(root.items[1].peer, root.items[0]);
  assert.deepEqual(events, ["b", "a"]);
  for (const disabled of [{ initialize: false }, { skipEvents: true }])
  {
    events = [];
    CjsGraph.from(Owner, values, { ...options, ...disabled });
    assert.deepEqual(events, []);
  }
});

test("a populated persisted property participates in dependency completion", () =>
{
  class PropertyUser
  {
    _peer = null;
    get peer() { return this._peer; }
    set peer(value) { this._peer = value; }
    Initialize() { assert.equal(this.peer.ready, true); events.push("property"); }
  }
  class Root { user = null; later = null; }
  CjsGraph.define(PropertyUser, { name: "CompletionPropertyUser", initialize: true, members: [
    { name: "peer", type: "rootRef", role: "property", edge: { kind: "ref", type: Node } }
  ] });
  CjsGraph.define(Root, { name: "CompletionPropertyRoot", members: [
    { name: "user", type: "rootRef", edge: { kind: "ref", type: PropertyUser } },
    { name: "later", type: "rootRef", edge: { kind: "ref", type: Node } }
  ] });
  events = [];
  CjsGraph.from(Root, { user: { peer: { _ref: "later" } }, later: { _id: "later", name: "later" } }, options);
  assert.deepEqual(events, ["later", "property"]);
});

test("an initialization failure stops pending completions without leaking into the next operation", () =>
{
  const failure = new Error("initialization failure");
  class Failing extends Node { Initialize() { events.push("failed"); throw failure; } }
  CjsGraph.define(Failing, { name: "CompletionFailing", chainTo: "CompletionOrderNode", initialize: true, members: [] });
  events = [];
  assert.throws(() => CjsGraph.from(Owner, { items: [
    { _type: "CompletionFailing" }, { name: "not reached" }
  ] }, options), error => error === failure);
  assert.deepEqual(events, ["failed"]);
  events = [];
  CjsGraph.from(Node, { name: "fresh" }, options);
  assert.deepEqual(events, ["fresh"]);
});
