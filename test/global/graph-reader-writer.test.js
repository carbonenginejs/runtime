import assert from "node:assert/strict";

import test from "node:test";

import "../../npm/dist/blue/index.js";

import { type, meta, be } from "../../npm/dist/blue/exposure/index.js";

import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";

import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";

import { GRAPH_RESERVED_KEYS } from "../../npm/dist/blue/exposure/graphTraits.js";

const events = [];

class Value extends IRoot
{
  first = 7;
  second = 9;
  child = null;
  other = null;
  items = [];
  _OnNotifyMember(name) { events.push([name, this.first, this.second, this.child]); }
}

meta.decorateField(Value, "first", type.int32);

meta.decorateField(Value, "second", type.int32);

meta.decorateField(Value, "child", type.object.ref("ValuesReaderTest"));

meta.decorateField(Value, "other", type.object.ref("ValuesReaderTest"));

meta.decorateField(Value, "items", type.list("ValuesReaderTest"));

be.define({ name: "ValuesReaderTest", interfaces: [ INotify ], members: [
  [be.ATTR, "first", be.PERSIST | be.NOTIFY],
  [be.ATTR, "second", be.PERSIST | be.NOTIFY],
  [be.ATTR, "child", be.PERSIST],
  [be.ATTR, "other", be.PERSIST],
  [be.ATTR, "items", be.PERSIST]
] })(Value);

test("explicit Values doors use the root service and retired Graph conveniences are absent", () =>
{
  const result = Value.from({ second: 22, first: 17 });
  assert.equal(result.constructor, Value);
  assert.equal(result.IsDestructed(), false);
  assert.equal(result.first, 17);
  assert.equal(result.second, 22);
  const values = result.GetValues();
  assert.equal(values._type, "ValuesReaderTest");
  assert.equal(values.first, 17);
  assert.equal(values.second, 22);
});

test("no member may be declared with a reserved values key", () =>
{
  assert.deepEqual([ ...GRAPH_RESERVED_KEYS ], [ "_type", "_id", "_ref", "_meta", "_guid", "_buildID" ]);
  for (const name of GRAPH_RESERVED_KEYS)
  {
    class Reserved extends IRoot { [name] = 0; }
    meta.decorateField(Reserved, name, type.int32);
    assert.throws(() => be.define({ name: `ValuesReserved${name}Test`, members: [ [be.ATTR, name, be.PERSIST] ] })(Reserved),
      new RegExp(`member "${name}" is named with a values key the graph reserves`));
  }
});
