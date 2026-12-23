import assert from "node:assert/strict";
import test from "node:test";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { GraphUpdater } from "../../src/blue/exposure/GraphUpdater.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { IBlueStructureListNotify } from "../../src/blue/exposure/interfaces/IBlueStructureListNotify.js";
import { meta, type, be } from "../../src/blue/exposure/index.js";

class Row
{
  amount = 0;
  vector = new Float32Array(3);
  color = new Float32Array(4);
  index = 0;
}
meta.decorateField(Row, "amount", meta.struct.FLOAT32_1(0, "value"));
meta.decorateField(Row, "vector", meta.struct.FLOAT32_3(4));
meta.decorateField(Row, "color", meta.struct.FLOAT32_4(16));
meta.decorateField(Row, "index", meta.struct.UINT32_1(32));
meta.struct.define({ size: 36 })(Row);
meta.define({ name: "JSONStructureRow" })(Row);
class Owner extends IRoot { rows = new BlueStructureList(Row); }
meta.decorateField(Owner, "rows", type.structList("JSONStructureRow"));
be.define({ name: "JSONStructureOwner", members: [[be.ATTR, "rows", be.PERSIST]] })(Owner);
class Observer extends IBlueStructureListNotify
{
  events = [];
  OnStructureListModified(event) { this.events.push(event); }
}
const JSON_OPTIONS = { target: "json", source: "json", skipInitialize: true };

function source()
{
  const owner = new Owner(), row = new Row();
  row.amount = NaN;
  row.vector.set([Infinity, -Infinity, 3]);
  row.color[0] = NaN;
  row.color[3] = -Infinity;
  row.index = 0xffffffff;
  owner.rows.Append(row);
  return owner;
}

test("GraphUpdater structure-list JSON output survives stringify without nonfinite loss", () =>
{
  const owner = source();
  const values = new GraphUpdater().GetValues(owner, JSON_OPTIONS);
  const json = JSON.parse(JSON.stringify(values));
  assert.equal(json.rows[0].value, "NaN");
  assert.deepEqual(json.rows[0].vector, ["Infinity", "-Infinity", 3]);
  assert.equal(json.rows[0].color[0], "NaN");
  assert.equal(json.rows[0].color[3], "-Infinity");
  const copy = new GraphUpdater().FromValues(json, JSON_OPTIONS);
  assert.deepEqual(copy.rows[0], owner.rows[0]);
  assert.equal(copy.rows[0].index, 0xffffffff);
  assert.notEqual(copy.rows[0].vector, owner.rows[0].vector);
});

test("GraphUpdater accepts JSON structure records through the owner and notifies only changes", () =>
{
  const owner = new Owner(), observer = new Observer(), updater = new GraphUpdater();
  owner.rows.SetNotify(observer);
  const values = { rows: [{ value: "NaN", vector: ["Infinity", "-Infinity", 0], color: Array(4).fill(0), index: 3 }] };
  assert.ok(updater.Update(owner, values, JSON_OPTIONS));
  assert.ok(Number.isNaN(owner.rows[0].amount));
  assert.equal(owner.rows[0].vector[0], Infinity);
  const { BLUE_STRUCTURE_LIST_CLEARED, BLUE_STRUCTURE_LIST_INSERTED } = IBlueStructureListNotify.Event;
  assert.deepEqual(observer.events, [BLUE_STRUCTURE_LIST_CLEARED, BLUE_STRUCTURE_LIST_INSERTED]);
  const held = owner.rows[0];
  assert.equal(updater.Update(owner, values, JSON_OPTIONS), false);
  assert.equal(owner.rows[0], held);
  assert.equal(observer.events.length, 2);
});

test("JSON record conversion uses declared fields and rejects an invalid field without appending it", () =>
{
  const owner = source(), item = new Row(), vector = item.vector;
  const json = BlueStructureList.blueStructureList_StructureJSONObject(owner.rows, owner.rows[0]);
  BlueStructureList.blueStructureList_JSONObjectToStructure(owner.rows, json, item);
  assert.equal(item.vector, vector);
  assert.deepEqual(item, owner.rows[0]);
  json.vector = ["nan", 0, 0];
  assert.throws(() => BlueStructureList.blueStructureList_JSONObjectToStructure(owner.rows, json, item), /vector/);
  assert.throws(() => new GraphUpdater().Update(owner, { rows: [json] }, JSON_OPTIONS), /vector/);
  assert.equal(owner.rows.GetSize(), 0, "clear precedes conversion, as on the script route");
});

test("Carbon script records retain numbers and reject JSON float text", () =>
{
  const owner = source();
  const values = BlueStructureList.blueStructureList_StructurePyObject(owner.rows, owner.rows[0]);
  assert.ok(Number.isNaN(values.value));
  assert.equal(values.color.length, 4);
  assert.ok(Number.isNaN(values.color[0]));
  assert.equal(values.color[3], -Infinity);
  const finite = new Row();
  owner.rows.clear();
  owner.rows.Append(finite);
  const record = BlueStructureList.blueStructureList_StructurePyObject(owner.rows, finite);
  record.value = "NaN";
  assert.throws(() => owner.rows.PyAppend(record), /value can not be converted/);
  record.value = Infinity;
  assert.throws(() => owner.rows.PyAppend(record), /out of range/);
  assert.equal(owner.rows.GetSize(), 1);
});
