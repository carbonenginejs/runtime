import test from "node:test";
import assert from "node:assert/strict";
import { CjsSOFEditManager } from "../../../npm/dist/sof/CjsSOFEditManager.js";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import "../../../npm/dist/blue/values.js";
import { EveSOFDataGenericString } from "../../../npm/dist/sof/generic/EveSOFDataGenericString.js";
import { EveSOFDataHullBanner } from "../../../npm/dist/sof/hull/EveSOFDataHullBanner.js";
import { EveSOFDataParameterColor } from "../../../npm/dist/sof/shared/EveSOFDataParameterColor.js";

test("SOF definition edits use one direct receiver and ignore equal writes", () =>
{
  const changes = [], context = {}, target = new EveSOFDataGenericString();
  const manager = new CjsSOFEditManager({ receive: change => changes.push(change) });
  manager.SetValues(target, { str: "visibility_group" }, context);
  manager.SetValues(target, { str: "visibility_group" }, context);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].target, target);
  assert.equal(changes[0].context, context);
  assert.deepEqual(changes[0].changes, [{ name: "str", kind: "string", before: "", after: "visibility_group" }]);
});

test("vectors retain backing storage and receipt values survive subsequent edits", () =>
{
  const changes = [], target = new EveSOFDataParameterColor(), original = target.value;
  const manager = new CjsSOFEditManager({ receive: change => changes.push(change) });
  manager.SetValues(target, { value: [2, 3, 4, 1] });
  manager.SetValues(target, { value: [5, 6, 7, 1] });
  assert.equal(target.value, original);
  assert.deepEqual(changes[0].changes[0].after, [2, 3, 4, 1]);
});

test("admitted list operations preserve identities and report membership/order", () =>
{
  const a = {}, b = {}, target = { items: [a, b] }, changes = [];
  const schema = { getSchema: () => ({ properties: [] }), getField: (_type, name) => name === "items" ? { name, type: { kind: "list" } } : null };
  const manager = new CjsSOFEditManager({ schema, receive: change => changes.push(change) });
  const result = manager.Apply(target, ["items"], () => { target.items.reverse(); return b; }, null, "move");
  assert.equal(result, b);
  assert.deepEqual(changes[0].changes[0].before, [a, b]);
  assert.deepEqual(changes[0].changes[0].after, [b, a]);
  assert.equal(changes[0].changes[0].after[0], b);
  manager.Apply(target, ["items"], () => false, null, "delete");
  assert.equal(changes.length, 1);
});

test("indexed declared fields read the indexed value and partial failures are reported", () =>
{
  const target = { data: [0, 0] }, changes = [], failure = new Error("setter failed");
  const schema = { getSchema: () => ({ properties: [] }), getField: (_type, name) => ({ name, key: "data", index: 1, type: { kind: "float32" } }) };
  const manager = new CjsSOFEditManager({ schema, receive: change => changes.push(change) });
  assert.throws(() => manager.Apply(target, ["y", "y"], () => { target.data[1] = 2; throw failure; }), error => error === failure);
  assert.deepEqual(changes[0].changes, [{ name: "y", kind: "float32", before: 0, after: 2 }]);
  assert.throws(() => manager.Apply(target, ["y"], () => { throw failure; }), error => error === failure);
  assert.equal(changes.length, 1);
});

test("unknown and read-only fields are rejected before mutation", () =>
{
  const target = new EveSOFDataGenericString(), changes = [];
  const manager = new CjsSOFEditManager({ receive: change => changes.push(change) });
  assert.throws(() => manager.SetValues(target, { str: "changed", absent: 3 }), /Unknown/);
  assert.equal(target.str, "");
  const schema = { getSchema: () => ({ properties: [] }), getField: () => ({ name: "str", edit: { read: true }, type: { kind: "string" } }) };
  assert.throws(() => new CjsSOFEditManager({ schema }).SetValues(target, { str: "changed" }), /not editable/);
  assert.equal(changes.length, 0);
});

test("map and set mutations snapshot membership and order without cloning objects", () =>
{
  const a = {}, b = {}, target = { map: new Map([[a, 1]]), set: new Set([a, b]) }, changes = [];
  const schema = { getSchema: () => ({ properties: [] }), getField: (_type, name) => ({ name, type: { kind: name } }) };
  const manager = new CjsSOFEditManager({ schema, receive: change => changes.push(change) });
  manager.Apply(target, ["map", "set"], () => { target.map.set(a, 2); target.set.delete(a); target.set.add(a); });
  const [map, set] = changes[0].changes;
  assert.equal(map.before.get(a), 1);
  assert.equal(map.after.get(a), 2);
  assert.deepEqual([...set.before], [a, b]);
  assert.deepEqual([...set.after], [b, a]);
  target.map.set(a, 3);
  assert.equal(map.after.get(a), 2);
  manager.Apply(target, ["map", "set"], () => { target.map.set(a, 3); target.set.add(a); });
  assert.equal(changes.length, 1);
});

test("banner authoring uses live properties while dictionary writes retain persisted storage", t =>
{
  const target = new EveSOFDataHullBanner(), control = new EveSOFDataHullBanner();
  const receipts = [], context = {};
  const manager = new CjsSOFEditManager({ receive: change => receipts.push(change) });
  const storage = target._scaling;
  const setAngleX = t.mock.method(target, "SetAngleX");

  assert.throws(() => manager.SetValues(target, { angleX: 60, lightOverride: null }), /not editable/);
  assert.equal(setAngleX.mock.callCount(), 0, "all names are validated before a setter runs");
  assert.equal(receipts.length, 0);

  control.angleX = 60;
  assert.deepEqual(manager.SetValues(target, { angleX: 60 }, context), new Set(["angleX"]));
  assert.equal(setAngleX.mock.callCount(), 1);
  assert.equal(target._scaling, storage);
  assert.deepEqual([...target.scaling], [...control.scaling]);
  assert.ok(Math.abs(target.GetAspectRatio() - target.GetTargetAspectRatio()) < 1e-6);
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].context, context);
  assert.deepEqual(receipts[0].changes, [{ name: "angleX", kind: "float32", before: 0, after: 60 }]);
  assert.deepEqual(manager.SetValues(target, { angleX: 60 }), new Set());
  assert.equal(receipts.length, 1, "equal direct values produce no receipt");

  control.name = "curved";
  control.angleY = 30;
  assert.deepEqual(manager.SetValues(target, { name: "curved", angleY: 30 }), new Set(["name", "angleY"]));
  assert.deepEqual([...target.scaling], [...control.scaling]);
  assert.deepEqual(receipts[1].changes.map(change => change.name), ["name", "angleY"]);

  const calls = setAngleX.mock.callCount(), scaleBeforeLoad = [...target.scaling];
  CjsSchema.setValues(target, { angleX: 20 });
  assert.equal(target.angleX, 20);
  assert.equal(setAngleX.mock.callCount(), calls, "dictionary loading writes the persisted backing row");
  assert.deepEqual([...target.scaling], scaleBeforeLoad);

  const failure = new Error("setter failed after mutation");
  const originalSetAngleY = target.SetAngleY;
  t.mock.method(target, "SetAngleY", function(value) { originalSetAngleY.call(this, value); throw failure; });
  assert.throws(() => manager.SetValues(target, { name: "partial", angleY: 45 }), error => error === failure);
  assert.deepEqual(receipts.at(-1).changes, [
    { name: "name", kind: "string", before: "curved", after: "partial" },
    { name: "angleY", kind: "float32", before: 30, after: 45 }
  ]);
  const receiveFailure = new Error("receiver failed");
  const rejectingManager = new CjsSOFEditManager({ receive: () => { throw receiveFailure; } });
  assert.throws(() => rejectingManager.SetValues(target, { angleY: 50 }), error =>
    error instanceof AggregateError && error.errors[0] === failure && error.errors[1] === receiveFailure);
});
