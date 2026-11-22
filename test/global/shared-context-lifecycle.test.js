import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { CreateAnchorTable, DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";

const nodeName = "SharedContextLifecycleNode";
const ref = type.rootRef(nodeName);
let completed = [];
class Node
{
  left = null;
  right = null;
  Initialize() { completed.push(this); }
}
meta.decorateField(Node, "left", ref);
meta.decorateField(Node, "right", ref);
meta.define(Node, { name: nodeName, interfaces: [ IInitialize ], members: [
  [ CjsSchema.exposure.ATTR, "left", 16 ],
  [ CjsSchema.exposure.ATTR, "right", 16 ]
] });

test("shared reads resolve forward aliases before completing borrowed dependencies once", () =>
{
  completed = [];
  const context = CreateAnchorTable();
  const allocations = [], registerCreated = context.registerCreated;
  context.registerCreated = (instance, complete) => {
    allocations.push(instance);
    registerCreated(instance, complete);
  };
  const reader = new DictReader({ importContext: context });
  const borrowed = new Node();
  const first = reader.CreateObject({ left: { _ref: "later" }, right: borrowed }, Node);
  const later = reader.CreateObject({ _id: "later", left: {} }, Node);
  borrowed.left = later.left;
  assert.deepEqual(completed, []);
  assert.deepEqual(new Set(allocations), new Set([first, later, later.left]));
  context.finalize();
  assert.equal(first.left, later);
  assert.equal(first.right, borrowed);
  assert.deepEqual(completed, []);
  context.initializeCreated();
  assert.deepEqual(completed, [later.left, later, first]);
  context.initializeCreated();
  assert.equal(completed.length, 3);
});

test("shared completion traverses borrowed nodes in reverse field order and ignores unread properties", () =>
{
  class Owner
  {
    left = null;
    right = null;
    get untouched() { assert.fail("unread persisted property invoked"); }
    set untouched(value) { assert.fail("unread persisted property assigned"); }
  }
  meta.decorateField(Owner, "left", ref);
  meta.decorateField(Owner, "right", ref);
  meta.decorateField(Owner, "untouched", type.rootRef(nodeName));
  meta.define(Owner, { name: "SharedContextLifecycleOwner", members: [
    [ CjsSchema.exposure.ATTR, "left", 16 ],
    [ CjsSchema.exposure.ATTR, "right", 16 ],
    [ meta.PROP_PERSISTED, "untouched" ]
  ] });
  const context = CreateAnchorTable(), order = [];
  const first = new Node(), second = new Node(), borrowed = new Node(), owner = new Owner();
  borrowed.left = second;
  owner.left = first;
  owner.right = borrowed;
  context.registerCreated(first, () => order.push("first"));
  context.registerCreated(second, () => order.push("second"));
  context.registerCreated(owner, () => order.push("owner"));
  context.deferListEdit({ finish: () => order.push("list"), cancel() {} });
  context.deferValuesCompletion(() => order.push("values"));
  context.initializeCreated();
  assert.deepEqual(order, ["second", "first", "owner", "list", "values"]);
});

test("failed shared completion clears queued callbacks", () =>
{
  const context = CreateAnchorTable(), order = [];
  const failure = new Error("initialization failed");
  const child = new Node(), owner = new Node();
  owner.left = child;
  context.registerCreated(child, () => { order.push("child"); throw failure; });
  context.registerCreated(owner, () => order.push("owner"));
  context.deferListEdit({ finish: () => order.push("list"), cancel: () => order.push("cancel") });
  context.deferValuesCompletion(() => order.push("values"));
  assert.throws(() => context.initializeCreated(), error => error === failure);
  assert.deepEqual(order, ["child", "cancel"]);
  assert.equal(context.isCreated(child), false);
  assert.equal(context.isCreated(owner), false);
  assert.equal(context.hasListEdits(), false);
  context.initializeCreated();
  assert.deepEqual(order, ["child", "cancel"]);
});

test("shared allocation tracking includes partially populated objects when a later member throws", () =>
{
  completed = [];
  const context = CreateAnchorTable(), allocations = [];
  const registerCreated = context.registerCreated;
  context.registerCreated = (instance, complete) => {
    allocations.push(instance);
    registerCreated(instance, complete);
  };
  const reader = new DictReader({ importContext: context, strict: true });
  assert.throws(() => reader.CreateObject({ left: {}, right: { _type: "UnknownSharedLifecycleClass" } }, Node), /not found/);
  assert.equal(allocations.length, 2);
  const [owner, child] = allocations;
  assert.ok(owner instanceof Node);
  assert.ok(child instanceof Node);
  assert.equal(owner.left, child);
  assert.equal(owner.right, null);
  assert.deepEqual(completed, []);
});
