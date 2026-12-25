import test from "node:test";
import assert from "node:assert/strict";
import { CjsSOFEditManager } from "../../../npm/dist/sof/CjsSOFEditManager.js";
import { EveSOFDataGenericString } from "../../../npm/dist/sof/generic/EveSOFDataGenericString.js";
import { EveSOFDataHullBanner } from "../../../npm/dist/sof/hull/EveSOFDataHullBanner.js";
import { EveSOFDataParameterColor } from "../../../npm/dist/sof/shared/EveSOFDataParameterColor.js";
import { EveSOFDataFactionColorSet } from "../../../npm/dist/sof/faction/EveSOFDataFactionColorSet.js";
import { ColorType } from "../../../npm/dist/global/consts/graphics/index.js";
import { meta, type } from "../../../npm/dist/blue/exposure/index.js";
import { EveSOFDataMgr } from "../../../npm/dist/sof/EveSOFDataMgr.js";
import { material } from "../../support/sofResMan.js";

// Small classes whose rows the edits name: a list, an indexed element and a read-only string.
class EditItems { items = []; }
meta.decorateField(EditItems, "items", type.list("EveSOFDataGenericString"));
meta.define({ name: "EditManagerTestItems", members: [ [ meta.ATTR, "items", meta.READWRITE ] ] })(EditItems);
class EditIndexed { data = [ 0, 0 ]; }
meta.decorateField(EditIndexed, "data", type.float32.array());
meta.define({ name: "EditManagerTestIndexed", members: [ [ meta.ATTR_INDEX, "y", meta.READWRITE, 1, "data" ] ] })(EditIndexed);
class EditReadOnly { str = ""; }
meta.decorateField(EditReadOnly, "str", type.string);
meta.define({ name: "EditManagerTestReadOnly", members: [ [ meta.ATTR, "str", meta.READ ] ] })(EditReadOnly);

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

test("an edit of a record's member goes to the data manager through the record's update door", () =>
{
  const dataMgr = new EveSOFDataMgr();
  const rust = material({ name: "rust", parameters: [{ name: "PaintColor", value: [1, 2, 3, 4] }] });
  assert.equal(dataMgr.UpdateMaterial("rust", rust), true);
  assert.deepEqual(Array.from(dataMgr.GetMaterialData("rust").parameters.get("PaintColor")), [1, 2, 3, 4]);
  // The data manager made the MaterialData, so it generates it again when UpdateMaterial is given the edited record
  // (EveSOFDataMgr.cpp:428-443); the edit manager only names the record.
  const manager = new CjsSOFEditManager({ dataMgr });
  manager.SetValues(rust.parameters[0], { value: [9, 8, 7, 6] }, null, rust);
  assert.deepEqual(Array.from(dataMgr.GetMaterialData("rust").parameters.get("PaintColor")), [9, 8, 7, 6]);
  // An edit that changes nothing tells nobody.
  manager.SetValues(rust.parameters[0], { value: [9, 8, 7, 6] }, null, rust);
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

test("a stored field naming one array element is written through SetValues as its whole array", () =>
{
  const target = new EveSOFDataFactionColorSet(), changes = [];
  const before = target.colors.map(value => Array.from(value));
  const manager = new CjsSOFEditManager({ receive: change => changes.push(change) });
  assert.equal(manager.SetValues(target, { Secondary: [ 0.25, 0.5, 0.75, 1 ] }), true);
  assert.deepEqual(Array.from(target.colors[ColorType.TYPE_SECONDARY]), [ 0.25, 0.5, 0.75, 1 ]);
  target.colors.forEach((value, index) =>
  {
    if (index !== ColorType.TYPE_SECONDARY) assert.deepEqual(Array.from(value), before[index]);
  });
  assert.deepEqual(changes[0].changes.map(change => change.name), [ "Secondary" ]);
  assert.equal(manager.SetValues(target, { Secondary: [ 0.25, 0.5, 0.75, 1 ] }), false);
  assert.equal(changes.length, 1);
});

test("admitted list operations preserve identities and report membership/order", () =>
{
  const a = {}, b = {}, target = new EditItems(), changes = [];
  target.items.push(a, b);
  const manager = new CjsSOFEditManager({ receive: change => changes.push(change) });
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
  const target = new EditIndexed(), changes = [], failure = new Error("setter failed");
  const manager = new CjsSOFEditManager({ receive: change => changes.push(change) });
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
  assert.throws(() => new CjsSOFEditManager().SetValues(new EditReadOnly(), { str: "changed" }), /not editable/);
  assert.equal(changes.length, 0);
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
  target.SetValues({ angleX: 20 });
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
