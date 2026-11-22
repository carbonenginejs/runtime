import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";

import { blue } from "../../src/blue/index.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { CjsSchema, type, meta } from "../../src/blue/schema/index.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { CjsGraph } from "../../src/global/graph/index.js";
import { VARTYPE } from "../../src/global/consts/blue.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { memberFacts } from "../../src/global/blueexposure/type.js";
import { exposure as be } from "#be";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

// A ported std::vector of objects says how it holds each item, as the C++ element type does:
// `std::vector<X>` is `type.object.embed.array("X")`, a vector of counted pointers `ref`, of raw pointers `weak`.

class ObjectArrayItem
{
  value = 0;
}
meta.decorateField(ObjectArrayItem, "value", type.int32);
CjsSchema.exposure.define({ name: "ObjectArrayItem", members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(ObjectArrayItem);

class ObjectArrayOwner
{
  embedded = [];
  counted = [];
  uncounted = [];
  raw = [];
  fixed = [];
}
meta.decorateField(ObjectArrayOwner, "embedded", type.object.embed.array("ObjectArrayItem"));
meta.decorateField(ObjectArrayOwner, "counted", type.object.ref.array("ObjectArrayItem"));
meta.decorateField(ObjectArrayOwner, "uncounted", type.object.ref.weak.array("ObjectArrayItem"));
meta.decorateField(ObjectArrayOwner, "raw", type.object.weak.array("ObjectArrayItem"));
meta.decorateField(ObjectArrayOwner, "fixed", type.object.embed.array("ObjectArrayItem", 3));
meta.define(ObjectArrayOwner, { name: "ObjectArrayOwner", members: [
    [ meta.ATTR, "embedded", be.PERSIST ],
    [ meta.ATTR, "counted", be.PERSIST ],
    [ meta.ATTR, "uncounted", be.PERSIST ],
    [ meta.ATTR, "raw", be.PERSIST ],
    [ meta.ATTR, "fixed", be.PERSIST ]
  ] });

const declared = name => carbonTypeOfEntry(memberRows(ObjectArrayOwner).find(member => member.name === name));
const graphRow = name => CjsGraph.getClassInfo(ObjectArrayOwner).compiled.members.find(member => member.name === name);

test("an object type's array declares an array whose item is that object type", () =>
{
  assert.deepEqual(declared("embedded"), { kind: "array", itemType: { kind: "root", className: "ObjectArrayItem" } });
  assert.deepEqual(declared("counted"), { kind: "array", itemType: { kind: "rootRef", className: "ObjectArrayItem" } });
  // The unowned pointer is a counted one that Destruct stops at: the row's edgeKind "refWeak" (below).
  assert.deepEqual(declared("uncounted"), { kind: "array", itemType: { kind: "rootRef", className: "ObjectArrayItem" } });
  assert.deepEqual(declared("raw"), { kind: "array", itemType: { kind: "rootWeak", className: "ObjectArrayItem" } });
  assert.deepEqual(declared("fixed"), { kind: "array", itemType: { kind: "root", className: "ObjectArrayItem" }, length: 3 });
});

test("an object type's array is a call: used bare it throws, and a count is a positive integer", () =>
{
  class Bare { items = []; }
  assert.throws(() => meta.decorateField(Bare, "items", type.object.embed.array), /array\(className\)/);
  assert.throws(() => type.object.ref.array("ObjectArrayItem", 0), /positive integer/);
});

test("an object type's array is written as a decorator, its one call last", async () =>
{
  // A decorator may end in only one call, so the class goes to `array`.
  const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
  const source = `import { type, meta } from ${JSON.stringify(schemaUrl)};
export class Decorated
{
  @type.object.embed.array("ObjectArrayItem", 2)
  items = [];
}
meta.define(Decorated, { name: "ObjectArrayDecorated" });`;
  const code = transformSync(source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  const { Decorated } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  assert.deepEqual(carbonTypeOfEntry(memberRows(Decorated).find(member => member.name === "items")),
    { kind: "array", itemType: { kind: "root", className: "ObjectArrayItem" }, length: 2 });
});

test("the graph holds each item as its object type does", () =>
{
  const edges = [ "embedded", "counted", "uncounted", "raw", "fixed" ].map(name => [ name, graphRow(name).edgeKind, graphRow(name).collection, graphRow(name).edgeType ]);
  assert.deepEqual(edges, [
    [ "embedded", "embed", "array", [ "ObjectArrayItem" ] ],
    [ "counted", "ref", "array", [ "ObjectArrayItem" ] ],
    [ "uncounted", "refWeak", "array", [ "ObjectArrayItem" ] ],
    [ "raw", "weak", "array", [ "ObjectArrayItem" ] ],
    [ "fixed", "embed", "array", [ "ObjectArrayItem" ] ]
  ]);
});

test("each array's row is a STD_VECTOR with no Blue interface", () =>
{
  const entries = ClassInfo.exposeToBlue(ObjectArrayOwner).entriesWithOurs;
  for (const name of [ "embedded", "counted", "uncounted", "raw", "fixed" ])
  {
    const { type: vartype, collection, iid } = entries.get(name);
    assert.deepEqual({ vartype, collection, iid }, { vartype: VARTYPE.STD_VECTOR, collection: "array", iid: null }, name);
  }
  assert.equal(entries.get("fixed").length, 3);
});

test("the graph writes a set's storage as the schema's compile does, so the readers' set branch is reached", () =>
{
  class ObjectSetOwner { items = []; }
  meta.decorateField(ObjectSetOwner, "items", type.set("ObjectArrayItem"));
  meta.define(ObjectSetOwner, { name: "ObjectSetOwner", members: [
    [ meta.ATTR, "items", be.PERSIST ]
  ] });
  const row = ClassInfo.exposeToBlue(ObjectSetOwner).entriesWithOurs.get("items");
  assert.equal(row, CjsGraph.getClassInfo(ObjectSetOwner).compiled.members.find(member => member.name === "items"));
  assert.deepEqual({ vartype: row.type, collection: row.collection, edgeKind: row.edgeKind }, { vartype: VARTYPE.IROOT, collection: "set", edgeKind: "ref" });
});

test("an array whose item names its object type holds any object that way, in both compiles", () =>
{
  class AnyRefOwner { items = []; }
  meta.decorateField(AnyRefOwner, "items", type.array("rootRef"));
  meta.define(AnyRefOwner, { name: "ObjectArrayAnyRefOwner", members: [
    [ meta.ATTR, "items", be.PERSIST ]
  ] });
  const row = ClassInfo.exposeToBlue(AnyRefOwner).entriesWithOurs.get("items");
  assert.deepEqual({ vartype: row.type, collection: row.collection, edgeKind: row.edgeKind, edgeType: row.edgeType },
    { vartype: VARTYPE.STD_VECTOR, collection: "array", edgeKind: "ref", edgeType: [] });
});

test("values build each embedded item as an instance of its class", () =>
{
  const owner = new ObjectArrayOwner();
  new DictReader().ReadInto(owner, { embedded: [ { _type: "ObjectArrayItem", value: 4 }, { _type: "ObjectArrayItem", value: 5 } ] }, null);
  assert.equal(owner.embedded.length, 2);
  assert.ok(owner.embedded.every(item => item instanceof ObjectArrayItem));
  assert.deepEqual(owner.embedded.map(item => item.value), [ 4, 5 ]);
});

test("values build an embedded item that names no class as the declared item class", () =>
{
  const owner = new ObjectArrayOwner();
  new DictReader().ReadInto(owner, { embedded: [ { value: 6 } ] }, null);
  assert.equal(owner.embedded.length, 1);
  assert.ok(owner.embedded[0] instanceof ObjectArrayItem);
  assert.equal(owner.embedded[0].value, 6);
});

// Expose the base IID as well as inheriting its implementation.
class ObjectArrayOtherItem extends ObjectArrayItem
{
}
meta.decorateField(ObjectArrayOtherItem, "value", type.int32);
CjsSchema.exposure.define({ name: "ObjectArrayOtherItem", interfaces: [ ObjectArrayItem ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(ObjectArrayOtherItem);

class ObjectArrayValuesOwner
{
  colors = [];
}
meta.decorateField(ObjectArrayValuesOwner, "colors", type.vec4.array());
meta.define(ObjectArrayValuesOwner, { name: "ObjectArrayValuesOwner", members: [
    [ meta.ATTR, "colors", be.PERSIST ]
  ] });

test("a std::vector is the graph's array, and its item row says what it holds", () =>
{
  const handlers = [ "embedded", "counted", "raw" ].map(name => [ name, CjsGraph._handlerOf(graphRow(name)).constructor.className, CjsGraph._handlerOf(graphRow(name).item).constructor.className, graphRow(name).item.edgeType ]);
  assert.deepEqual(handlers, [
    [ "embedded", "CjsGraphTypeArray", "CjsGraphTypeIRoot", [ "ObjectArrayItem" ] ],
    [ "counted", "CjsGraphTypeArray", "CjsGraphTypeObject", [ "ObjectArrayItem" ] ],
    [ "raw", "CjsGraphTypeArray", "CjsGraphTypeObject", [ "ObjectArrayItem" ] ]
  ]);
  const colors = CjsGraph.getClassInfo(ObjectArrayValuesOwner).compiled.members.find(member => member.name === "colors");
  assert.equal(CjsGraph._handlerOf(colors).constructor.className, "CjsGraphTypeArray");
  assert.equal(colors.edgeKind, null);
  assert.equal(colors.type, VARTYPE.STD_VECTOR);
});

test("a vector of references reads each bag into the object at its position when its _type names that class", () =>
{
  const owner = new ObjectArrayOwner();
  const first = Object.assign(new ObjectArrayItem(), { value: 1 }), second = Object.assign(new ObjectArrayItem(), { value: 2 });
  owner.counted = [ first, second ];
  const list = owner.counted;

  CjsGraph.set(owner, { counted: [ { _type: "ObjectArrayItem", value: 7 }, { _type: "ObjectArrayOtherItem", value: 8 }, { value: 9 } ] });
  assert.equal(owner.counted, list, "the array is kept");
  assert.equal(owner.counted[0], first, "same _type: read in place");
  assert.equal(first.value, 7);
  assert.notEqual(owner.counted[1], second, "another _type: a new object");
  assert.ok(owner.counted[1] instanceof ObjectArrayOtherItem);
  assert.ok(owner.counted[2] instanceof ObjectArrayItem, "a new position creates the declared class");
  assert.deepEqual(owner.counted.map(item => item.value), [ 7, 8, 9 ]);

  assert.equal(CjsGraph.set(owner, { counted: [ { value: 7 }, { _type: "ObjectArrayOtherItem", value: 8 }, { value: 9 } ] }).counted, undefined, "a matching value is no change");
  CjsGraph.set(owner, { counted: [ { value: 3 } ] });
  assert.deepEqual([ owner.counted.length, owner.counted[0] ], [ 1, first ]);
});

test("a vector of embedded objects reads each bag into the object at its position, and refuses another _type", () =>
{
  const owner = new ObjectArrayOwner();
  CjsGraph.set(owner, { embedded: [ { value: 1 }, { value: 2 } ] });
  const held = owner.embedded.slice();
  CjsGraph.set(owner, { embedded: [ { value: 3 }, { value: 4 } ] });
  assert.deepEqual([ owner.embedded[0] === held[0], owner.embedded[1] === held[1] ], [ true, true ]);
  assert.deepEqual(owner.embedded.map(item => item.value), [ 3, 4 ]);
  assert.throws(() => CjsGraph.set(owner, { embedded: [ { _type: "ObjectArrayOtherItem", value: 5 } ] }), /Expected ObjectArrayItem but got _type ObjectArrayOtherItem/);
});

test("a vector of values writes each element into the storage it holds", () =>
{
  const owner = new ObjectArrayValuesOwner();
  CjsGraph.set(owner, { colors: [ [ 1, 2, 3, 4 ], [ 5, 6, 7, 8 ] ] });
  const held = owner.colors.slice();
  CjsGraph.set(owner, { colors: [ [ 0.5, 0.5, 0.5, 1 ], [ 5, 6, 7, 8 ] ] });
  assert.deepEqual([ owner.colors[0] === held[0], owner.colors[1] === held[1] ], [ true, true ], "no new typed array per write");
  assert.deepEqual(Array.from(owner.colors[0]), [ 0.5, 0.5, 0.5, 1 ]);
});

test("a vector element waiting on a _ref fills its own slot of the change record", () =>
{
  class ForwardRefOwner { refs = []; embeds = []; other = null; }
  meta.decorateField(ForwardRefOwner, "refs", type.object.ref.array("ObjectArrayItem"));
  meta.decorateField(ForwardRefOwner, "embeds", type.object.embed.array("ObjectArrayItem"));
  meta.decorateField(ForwardRefOwner, "other", type.object.ref("ObjectArrayItem"));
  meta.define(ForwardRefOwner, { name: "ObjectArrayForwardRefOwner", members: [
    [ meta.ATTR, "refs", be.PERSIST ],
    [ meta.ATTR, "embeds", be.PERSIST ],
    [ meta.ATTR, "other", be.PERSIST ]
  ] });
  const owner = new ForwardRefOwner();
  const changes = CjsGraph.set(owner, { refs: [ { value: 2 }, { _ref: 9 } ], embeds: [ { value: 4 }, { _ref: 9 } ], other: { _id: 9, value: 3 } });

  assert.equal(owner.refs[1], owner.other);
  assert.equal(owner.embeds[1].value, 3);
  assert.ok(Array.isArray(changes.refs) && Array.isArray(changes.embeds), "a vector's record is an array");
  assert.deepEqual([ changes.refs[0], changes.refs[1] ], [ owner.refs[0], owner.other ]);
  assert.deepEqual([ changes.embeds[0], changes.embeds[1] ], [ owner.embeds[0], owner.embeds[1] ]);
  assert.doesNotThrow(() => CjsGraph.set(new ForwardRefOwner(), changes), "the record replays through set");
});

test("DictReader and the Copier write a vector of values into the element storage it holds", () =>
{
  const owner = new ObjectArrayValuesOwner();
  owner.colors = [ new Float32Array([ 1, 2, 3, 4 ]), new Float32Array([ 5, 6, 7, 8 ]) ];
  const held = owner.colors.slice();

  new DictReader().ReadInto(owner, { colors: [ [ 0.5, 0.5, 0.5, 1 ], [ 5, 6, 7, 8 ] ] }, null);
  assert.deepEqual([ owner.colors[0] === held[0], owner.colors[1] === held[1] ], [ true, true ], "DictReader: no new typed array");
  assert.deepEqual(Array.from(owner.colors[0]), [ 0.5, 0.5, 0.5, 1 ]);

  const source = new ObjectArrayValuesOwner();
  source.colors = [ new Float32Array([ 9, 9, 9, 9 ]), new Float32Array([ 8, 8, 8, 8 ]) ];
  blue.classes.CopyTo(source, owner);
  assert.deepEqual([ owner.colors[0] === held[0], owner.colors[1] === held[1] ], [ true, true ], "Copier: no new typed array");
  assert.deepEqual(owner.colors.map(color => Array.from(color)), [ [ 9, 9, 9, 9 ], [ 8, 8, 8, 8 ] ]);

  new DictReader().ReadInto(owner, { colors: [ [ 1, 1, 1, 1 ] ] }, null);
  assert.deepEqual(owner.colors.map(color => Array.from(color)), [ [ 1, 1, 1, 1 ] ], "another length is assigned");
});

test("a vector of values that starts empty gets typed elements, which later reads and copies fill", () =>
{
  class StartsEmpty { colors = []; tints = []; }
  meta.decorateField(StartsEmpty, "colors", type.vec4.array());
  meta.decorateField(StartsEmpty, "tints", type.list("color"));
  meta.define(StartsEmpty, { name: "ObjectArrayStartsEmpty", members: [
    [ meta.ATTR, "colors", be.PERSIST ],
    [ meta.ATTR, "tints", be.PERSIST ]
  ] });
  const owner = new StartsEmpty();
  new DictReader().ReadInto(owner, { colors: [ [ 1, 2, 3, 4 ] ], tints: [ [ 1, 1, 1, 1 ] ] }, null);
  assert.ok(owner.colors[0] instanceof Float32Array && owner.tints[0] instanceof Float32Array, "the first read stores typed storage");

  const held = [ owner.colors[0], owner.tints[0] ];
  new DictReader().ReadInto(owner, { colors: [ [ 5, 6, 7, 8 ] ], tints: [ [ 0, 0, 0, 1 ] ] }, null);
  assert.deepEqual([ owner.colors[0] === held[0], owner.tints[0] === held[1] ], [ true, true ], "later reads fill it");
  const source = Object.assign(new StartsEmpty(), { colors: [ new Float32Array([ 9, 9, 9, 9 ]) ], tints: [ new Float32Array([ 2, 2, 2, 2 ]) ] });
  blue.classes.CopyTo(source, owner);
  assert.deepEqual([ owner.colors[0] === held[0], owner.tints[0] === held[1] ], [ true, true ], "and copies");
  assert.deepEqual([ Array.from(owner.colors[0]), Array.from(owner.tints[0]) ], [ [ 9, 9, 9, 9 ], [ 2, 2, 2, 2 ] ]);
});

test("a vector of values given its own elements in another order keeps every value", () =>
{
  const owner = new ObjectArrayValuesOwner();
  const reorder = () => [ owner.colors[1], owner.colors[0] ];
  owner.colors = [ new Float32Array([ 1, 1, 1, 1 ]), new Float32Array([ 2, 2, 2, 2 ]) ];
  new DictReader().ReadInto(owner, { colors: reorder() }, null);
  assert.deepEqual(owner.colors.map(color => color[0]), [ 2, 1 ], "DictReader");
  CjsGraph.set(owner, { colors: reorder() });
  assert.deepEqual(owner.colors.map(color => color[0]), [ 1, 2 ], "the graph");
  const source = new ObjectArrayValuesOwner();
  source.colors = reorder();
  blue.classes.CopyTo(source, owner);
  assert.deepEqual(owner.colors.map(color => color[0]), [ 2, 1 ], "the Copier");
});

test("a class's defaults keep their own element storage, so an in-place write does not change them", () =>
{
  class DefaultColorsOwner { colors = [ new Float32Array([ 1, 1, 1, 1 ]) ]; }
  meta.decorateField(DefaultColorsOwner, "colors", type.vec4.array());
  meta.define(DefaultColorsOwner, { name: "ObjectArrayDefaultColorsOwner", members: [
    [ meta.ATTR, "colors", be.PERSIST ]
  ] });
  const first = CjsGraph.from(DefaultColorsOwner, { colors: [ [ 9, 9, 9, 9 ] ] });
  assert.deepEqual(Array.from(first.colors[0]), [ 9, 9, 9, 9 ]);
  assert.deepEqual(CjsGraph.get(first).colors.map(color => Array.from(color)), [ [ 9, 9, 9, 9 ] ], "differs from the default");
  assert.equal(CjsGraph.get(new DefaultColorsOwner()).colors, undefined, "a fresh instance is at its default");
});

test("Blue's own row holds an object array's count, before the graph writes", () =>
{
  assert.equal(memberFacts(declared("fixed"), "fixed").length, 3);
  assert.equal(memberFacts(declared("embedded"), "embedded").length, 0);
});
