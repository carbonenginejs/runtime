import { runInNewContext } from "node:vm";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph, ICjsGraphRoot } from "../../src/global/graph/index.js";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { meta as schemaMeta, meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { memberFacts } from "../../src/global/blueexposure/type.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { IListNotify } from "../../src/blue/exposure/IListNotify.js";
import { INotify } from "../../src/blue/exposure/INotify.js";

const float = VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: "float32" }, "value") });

test("anchored references enforce declared types in either input order", () =>
{
  class Expected {}
  class Derived extends Expected {}
  class Wrong {}
  class Aliases { anchor = null; object = null; items = []; map = new Map(); }
  meta.define({ name: "GraphAliasExpected" })(Expected);
  meta.define({ name: "GraphAliasDerived", chainTo: Expected })(Derived);
  meta.define({ name: "GraphAliasWrong" })(Wrong);
  meta.decorateField(Aliases, "anchor", type.object.ref());
  meta.decorateField(Aliases, "object", type.object.ref("GraphAliasExpected"));
  meta.decorateField(Aliases, "items", type.list("GraphAliasExpected"));
  meta.decorateField(Aliases, "map", type.map("GraphAliasExpected"));
  meta.define({
    name: "GraphAliasOwner",
    members: [
      [ meta.ATTR, "anchor", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "object", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "map", meta.READWRITE | meta.PERSIST ]
    ]
  })(Aliases);
  const options = { allowedOrigins: ClassInfo.typedOrigins };
  const shapes = [ ["object", ref => ref], ["items", ref => [ref]], ["map", ref => ({ item: ref })] ];
  for (const [key, wrap] of shapes)
  {
    for (const forward of [false, true])
    {
      const values = type => Object.fromEntries(forward
        ? [[key, wrap({ _ref: "target" })], ["anchor", { _type: type, _id: "target" }]]
        : [["anchor", { _type: type, _id: "target" }], [key, wrap({ _ref: "target" })]]);
      assert.throws(() => CjsGraph.from(Aliases, values("GraphAliasWrong"), options), /not assignable/);
      assert.throws(() => CjsGraph.set(new Aliases(), values("GraphAliasWrong"), options), /not assignable/);
      const result = CjsGraph.from(Aliases, values("GraphAliasDerived"), options);
      const held = key === "object" ? result.object : key === "items" ? result.items[0] : result.map.get("item");
      assert.equal(held, result.anchor);
      assert.ok(held instanceof Derived);
    }
    // Equality shortcuts must not admit a previously invalid stored alias either.
    const invalid = new Aliases(), wrong = new Wrong();
    invalid[key] = key === "map" ? new Map([["item", wrong]]) : wrap(wrong);
    assert.throws(() => CjsGraph.set(invalid, { [key]: wrap({ _ref: "target" }) },
      { ...options, idMap: new Map([["target", wrong]]) }), /not assignable/);
  }
});

test("value operations honor explicit row origins through nested objects and cached tables", () =>
{
  class OriginValue
  {
    native = 0;
    extra = 0;
    privateValue = 0;
    child = null;
  }
  const { exposure: be, meta, type } = CjsSchema;
  schemaMeta.decorateField(OriginValue, "native", type.int32);
  schemaMeta.decorateField(OriginValue, "extra", type.int32);
  schemaMeta.decorateField(OriginValue, "privateValue", type.int32);
  schemaMeta.decorateField(OriginValue, "child", type.object.ref("GraphOriginValue"));
  be.define({
    name: "GraphOriginValue",
    members: [
      [ be.ATTR, "native", be.READWRITE | be.PERSIST ],
      [ be.ATTR, "child", be.READWRITE | be.PERSIST ],
      [ meta.ATTR, "extra", meta.PERSIST ]
    ]
  })(OriginValue);

  const value = new OriginValue();
  Object.assign(value, { native: 1, extra: 2, privateValue: 3, child: new OriginValue() });
  Object.assign(value.child, { native: 4, extra: 5, privateValue: 6 });
  const blue = { allowedOrigins: ClassInfo.blueOrigins, full: true, skipEvents: true };
  const exposed = { allowedOrigins: ClassInfo.valuesOrigins, full: true, skipEvents: true };

  // Warm the typed cache first: the default exposed view must not reuse its rows.
  assert.equal(CjsGraph.get(value, { full: true, persistOnly: false, allowedOrigins: ClassInfo.typedOrigins }).privateValue, 3);
  assert.deepEqual(CjsGraph.get(value, blue), { native: 1, child: { native: 4, child: null } });
  assert.deepEqual(CjsGraph.get(value, exposed), { native: 1, extra: 2, child: { native: 4, extra: 5, child: null } });
  assert.deepEqual(CjsGraph.get(value, { full: true, allowedOrigins: [] }), {});
  assert.deepEqual(CjsGraph.get(value, { full: true, allowedOrigins: [ ClassInfo.Origin.BLUE_IMPOSTER ] }), { extra: 2 });
  assert.deepEqual(CjsGraph.get(value, { full: true, persistOnly: false, allowedOrigins: [ ClassInfo.Origin.CJS ] }), { privateValue: 3 });

  assert.deepEqual(CjsGraph.get(value, { full: true, persistOnly: false }), CjsGraph.get(value, exposed));
  assert.equal(CjsGraph.getClassInfo(OriginValue).compiled.members.find(row => row.name === "privateValue").origin, ClassInfo.Origin.CJS);
  const defaultTarget = new OriginValue();
  CjsGraph.set(defaultTarget, { native: 1, extra: 2, privateValue: 3, child: { native: 4, extra: 5, privateValue: 6 } });
  assert.deepEqual([ defaultTarget.child.native, defaultTarget.child.extra, defaultTarget.child.privateValue ], [ 4, 5, 0 ]);
  assert.deepEqual([ defaultTarget.native, defaultTarget.extra, defaultTarget.privateValue ], [ 1, 2, 0 ]);
  assert.equal(CjsGraph.diff(defaultTarget, { privateValue: 3 }), false);
  const defaultCreated = CjsGraph.from(OriginValue, { native: 1, extra: 2, privateValue: 3 });
  assert.equal(defaultCreated.privateValue, 0);
  assert.deepEqual(CjsGraph.get(defaultCreated), { native: 1, extra: 2 });

  const input = { native: 7, extra: 8, privateValue: 9, child: { native: 10, extra: 11, privateValue: 12 } };
  assert.deepEqual(CjsGraph.diff(value, input, blue), { native: 7, child: { native: 10 } });
  CjsGraph.set(value, input, blue);
  assert.equal(value.native, 7);
  assert.equal(value.extra, 2);
  assert.equal(value.privateValue, 3);
  assert.equal(value.child.native, 10);
  assert.equal(value.child.extra, 5);
  assert.equal(value.child.privateValue, 6);
  assert.equal(CjsGraph.diff(value, input, blue), false);

  const made = CjsGraph.from(OriginValue, input, blue);
  assert.deepEqual([ made.native, made.extra, made.privateValue, made.child.native, made.child.extra ], [ 7, 0, 0, 10, 0 ]);
  const clone = CjsGraph.clone(value, blue);
  assert.deepEqual(CjsGraph.get(clone, { full: true }), CjsGraph.get(made, { full: true }));
  const copied = new OriginValue();
  CjsGraph.copy(value, copied, blue);
  assert.deepEqual(CjsGraph.get(copied, { full: true }), CjsGraph.get(made, { full: true }));

  // Mutating an option array or changing request order cannot retain the previous selection.
  const origins = [ ClassInfo.Origin.BLUE ];
  assert.equal(Object.hasOwn(CjsGraph.get(value, { full: true, allowedOrigins: origins }), "extra"), false);
  origins.push(ClassInfo.Origin.BLUE_IMPOSTER);
  assert.equal(CjsGraph.get(value, { full: true, allowedOrigins: origins }).extra, 2);
  assert.throws(() => CjsGraph.get(value, { allowedOrigins: null }), /allowedOrigins must be an array/);
  const incoming = new OriginValue();
  Object.defineProperty(incoming, "extra", { get() { assert.fail("excluded live member was read"); } });
  assert.deepEqual(CjsGraph.getEmbeddedValues(incoming, blue), { native: 0, child: null });
});

test("origin-filtered default comparison uses the selected row when an exposed name is shadowed", () =>
{
  class OriginBase { native = 1; }
  class OriginDerived extends OriginBase { extra = 2; }
  const { exposure: be, meta, type } = CjsSchema;
  schemaMeta.decorateField(OriginBase, "native", type.int32);
  be.define({
    name: "GraphOriginBase",
    members: [
      [ be.ATTR, "value", be.PERSIST, "native" ]
    ]
  })(OriginBase);
  schemaMeta.decorateField(OriginDerived, "extra", type.int32);
  be.define({
    name: "GraphOriginDerived",
    chainTo: OriginBase,
    members: [
      [ meta.ATTR, "value", meta.PERSIST, "extra" ]
    ]
  })(OriginDerived);

  const value = new OriginDerived();
  const options = { allowedOrigins: ClassInfo.blueOrigins };
  assert.deepEqual(CjsGraph.get(value, options), {});
  value.native = 2;
  assert.deepEqual(CjsGraph.get(value, options), { value: 2 }, "the base change cannot equal the shadowing row's default");
  assert.deepEqual(CjsGraph.get(value), {}, "the ordinary values view still selects the derived row");
});


class Leaf
{
  name = "";
  weight = 1;
  position = new Float32Array(3);
}

class Special extends Leaf
{
  extra = 0;
}

class Row
{
  value = 0;
}

class Holder
{
  name = "";
  child = null;
  other = null;
  items = [];
  rows = [];
  slots = [ null, null ];
}

meta.decorateField(Leaf, "name", type.string);
meta.decorateField(Leaf, "weight", type.float32);
meta.decorateField(Leaf, "position", type.vec3);
meta.define({
  name: "GraphValueLeaf",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "position", meta.READWRITE | meta.PERSIST ]
  ]
})(Leaf);
meta.decorateField(Special, "extra", type.float32);
meta.define({
  name: "GraphValueSpecial",
  chainTo: Leaf,
  members: [
    [ meta.ATTR, "extra", meta.READWRITE | meta.PERSIST ]
  ]
})(Special);
meta.decorateField(Row, "value", type.float32);
meta.define({
  name: "GraphValueRow",
  members: [
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})(Row);
meta.decorateField(Holder, "name", type.string);
meta.decorateField(Holder, "child", type.object.ref("GraphValueLeaf"));
meta.decorateField(Holder, "other", type.object.ref());
meta.decorateField(Holder, "items", type.list("GraphValueLeaf"));
meta.decorateField(Holder, "rows", type.object.embed.array("GraphValueRow"));
meta.decorateField(Holder, "slots", type.object.ref.array("GraphValueLeaf"));
meta.define({
  name: "GraphValueHolder",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "other", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR_INDEX, "first", meta.READWRITE | meta.PERSIST, 0, "slots" ],
    [ meta.ATTR_INDEX, "second", meta.READWRITE | meta.PERSIST, 1, "slots" ]
  ]
})(Holder);

function leaf(name, weight = 1)
{
  const object = new Leaf();
  object.name = name;
  object.weight = weight;
  return object;
}

test("get writes declared members, independent arrays and null", () =>
{
  const holder = new Holder();
  holder.name = "h";
  holder.child = leaf("a", 2);
  holder.child.position.set([ 1, 2, 3 ]);
  holder.rows.push(new Row());

  const values = CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true });
  assert.deepEqual(values, {
    name: "h",
    child: { name: "a", weight: 2, position: [ 1, 2, 3 ] },
    other: null,
    items: [],
    rows: [ { value: 0 } ]
  });

  values.child.position[0] = 9;
  assert.equal(holder.child.position[0], 1);
});

test("get writes a shared object once, anchors it on second sight and closes a cycle", () =>
{
  class Node
  {
    next = null;
  }
  meta.decorateField(Node, "next", type.object.ref("GraphValueNode"));
  meta.define({
    name: "GraphValueNode",
    members: [
      [ meta.ATTR, "next", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);

  const shared = leaf("shared");
  const holder = new Holder();
  holder.child = shared;
  holder.items.push(shared, leaf("own"), null);

  const values = CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true });
  assert.equal(values.child._id, 1);
  assert.deepEqual(values.items[0], { _ref: 1 });
  assert.equal(values.items[1].name, "own");
  assert.equal(values.items[2], null);

  const flat = CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true, refs: false });
  assert.equal(flat.child._id, undefined);
  assert.equal(flat.items[0].name, "shared");

  const node = new Node();
  node.next = node;
  assert.deepEqual(CjsGraph.get(node, { allowedOrigins: ClassInfo.typedOrigins, full: true }), { _id: 1, next: { _ref: 1 } });
});

test("get writes _type only where the class differs from the declared one, unless forced", () =>
{
  const holder = new Holder();
  holder.child = leaf("declared");
  holder.items.push(new Special());
  holder.other = new Row();

  const tagged = CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true, typeTags: true });
  assert.equal(tagged._type, "GraphValueHolder");
  assert.equal(tagged.child._type, undefined);
  assert.equal(tagged.items[0]._type, "GraphValueSpecial");
  assert.equal(tagged.other._type, "GraphValueRow");

  const forced = CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true, forceTypeTags: true });
  assert.equal(forced.child._type, "GraphValueLeaf");
  assert.equal(CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true }).child._type, undefined);
});

test("get omits an empty indexed slot and reads a filled one", () =>
{
  const holder = new Holder();
  holder.slots[1] = leaf("slot");

  const values = CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true });
  assert.equal(Object.hasOwn(values, "first"), false);
  assert.equal(values.second.name, "slot");
});

test("get refuses an unregistered object rather than dropping it", () =>
{
  class Unknown {}
  const holder = new Holder();
  holder.other = new Unknown();
  assert.throws(() => CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true }), /Unknown graph class/);
});

test("struct handler writes an embedded object", () =>
{
  class Embed
  {
    row = new Row();
  }
  meta.decorateField(Embed, "row", type.rawStruct("GraphValueRow"));
  meta.define({
    name: "GraphValueEmbed",
    members: [
      [ meta.ATTR, "row", meta.READWRITE | meta.PERSIST ]
    ]
  })(Embed);
  assert.deepEqual(CjsGraph.get(new Embed(), { allowedOrigins: ClassInfo.typedOrigins, full: true }), { row: { value: 0 } });
});

test("set skips equal members, records changed ones and returns false when nothing changed", () =>
{
  const object = leaf("a", 2);
  const position = object.position;

  assert.equal(CjsGraph.set(object, { name: "a", weight: 2, position: [ 0, 0, 0 ] }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.deepEqual(CjsGraph.set(object, { name: "b", position: [ 1, 2, 3 ] }, { allowedOrigins: ClassInfo.typedOrigins }), { name: "b", position: [ 1, 2, 3 ] });
  assert.equal(object.position, position, "typed storage keeps its identity");
  assert.equal(CjsGraph.set(object, { name: "b" }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(CjsGraph.set(object, null, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(CjsGraph.set(object, {}, { allowedOrigins: ClassInfo.typedOrigins }), false);
});

test("set refuses what is not valid input, leaving the handler unasked", () =>
{
  const object = leaf("a");

  assert.throws(() => CjsGraph.set(object, { weight: "heavy" }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value for graph member: GraphValueLeaf.weight/);
  assert.throws(() => CjsGraph.set(object, { position: [ 1, 2 ] }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
  assert.throws(() => CjsGraph.set(object, { name: 12 }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
  assert.throws(() => CjsGraph.set(new Holder(), { child: [] }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
  assert.throws(() => CjsGraph.set(new Holder(), { items: {} }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
  assert.equal(object.name, "a");

  assert.throws(() => CjsGraph.set(object, leaf("live"), { allowedOrigins: ClassInfo.typedOrigins }), /requires plain values/);
  assert.throws(() => CjsGraph.set(object, [], { allowedOrigins: ClassInfo.typedOrigins }), /requires plain values/);
  assert.throws(() => CjsGraph.set(object, { nothing: 1 }, { allowedOrigins: ClassInfo.typedOrigins }), /Unknown graph member/);

  // Unvalidated, the conversion itself refuses it, as ConvertFromPython<STDSTRING> does (BlueVariable.cpp:887-891); the
  // deleted handler wrote "12".
  assert.throws(() => CjsGraph.set(object, { name: 12 }, { allowedOrigins: ClassInfo.typedOrigins, validate: false }), /Invalid value for graph member/);
});

test("set reads a bag into the held object, recording a nested bag", () =>
{
  const holder = new Holder();
  const child = holder.child = leaf("a");

  assert.deepEqual(CjsGraph.set(holder, { child: { name: "b" } }, { allowedOrigins: ClassInfo.typedOrigins }), { child: { name: "b" } });
  assert.equal(holder.child, child);
  assert.equal(child.name, "b");
  assert.equal(CjsGraph.set(holder, { child: { name: "b" } }, { allowedOrigins: ClassInfo.typedOrigins }), false);
});

test("set replaces a reference, recording the live object", () =>
{
  const holder = new Holder();
  const live = leaf("live");

  assert.deepEqual(CjsGraph.set(holder, { child: live }, { allowedOrigins: ClassInfo.typedOrigins }), { child: live });
  assert.equal(holder.child, live);
  assert.equal(CjsGraph.set(holder, { child: live }, { allowedOrigins: ClassInfo.typedOrigins }), false);

  const changes = CjsGraph.set(holder, { child: { _type: "GraphValueSpecial", extra: 4 } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(holder.child.constructor, Special);
  assert.equal(changes.child, holder.child);

  assert.deepEqual(CjsGraph.set(holder, { child: null }, { allowedOrigins: ClassInfo.typedOrigins }), { child: null });
  assert.equal(holder.child, null);
  assert.equal(CjsGraph.set(holder, { child: null }, { allowedOrigins: ClassInfo.typedOrigins }), false);
});

test("set writes through an indexed slot", () =>
{
  const holder = new Holder();
  const slots = holder.slots;

  CjsGraph.set(holder, { second: { name: "slot" } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(holder.slots, slots);
  assert.equal(holder.slots[1].name, "slot");
  assert.equal(holder.slots[0], null);
});

test("a plain array replaces a list in place: objects stay, bags are new, the rest removed", () =>
{
  const holder = new Holder();
  const items = holder.items;
  const stays = leaf("stays"), removed = leaf("removed");
  items.push(stays, removed);

  const changes = CjsGraph.set(holder, { items: [ { name: "new" }, stays ] }, { allowedOrigins: ClassInfo.typedOrigins });

  assert.equal(holder.items, items, "list storage keeps its identity");
  assert.equal(items.length, 2);
  assert.equal(items[0].name, "new");
  assert.equal(items[1], stays);
  assert.deepEqual(changes, { items: [ items[0], stays ] });
  assert.notEqual(changes.items, items, "the record does not alias the list");
});

test("order counts: the same objects in another order are a change, reordered in place", () =>
{
  const holder = new Holder();
  const items = holder.items;
  const a = leaf("a"), b = leaf("b"), c = leaf("c");
  items.push(a, b, c);

  assert.equal(CjsGraph.set(holder, { items: [ a, b, c ] }, { allowedOrigins: ClassInfo.typedOrigins }), false);

  const changes = CjsGraph.set(holder, { items: [ b, c, a ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.notEqual(changes, false);
  assert.deepEqual(changes.items, [ b, c, a ]);
  assert.equal(holder.items, items);
  assert.equal(items[0], b);
  assert.equal(items[1], c);
  assert.equal(items[2], a);
});

test("a null empties a list in place, and a member holding no list stays that way", () =>
{
  const holder = new Holder();
  const items = holder.items;
  items.push(leaf("a"));

  assert.deepEqual(CjsGraph.set(holder, { items: null }, { allowedOrigins: ClassInfo.typedOrigins }), { items: [] });
  assert.equal(holder.items, items);
  assert.equal(items.length, 0);

  holder.items = null;
  assert.equal(CjsGraph.set(holder, { items: null }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(holder.items, null);
});

test("a list that already matches is no change, including bags and live items", () =>
{
  const holder = new Holder();
  const first = leaf("a", 2);
  holder.items.push(first);

  assert.equal(CjsGraph.set(holder, { items: [ first ] }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(CjsGraph.set(holder, { items: CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true }).items }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(CjsGraph.set(holder, { items: holder.items }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(holder.items[0], first);

  // A bag has no identity, so a changed bag is a new object: never positional.
  CjsGraph.set(holder, { items: [ { name: "b" } ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.notEqual(holder.items[0], first);
  assert.equal(holder.items[0].weight, 1);

  CjsGraph.set(holder, { items: null }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(holder.items, []);
  assert.equal(CjsGraph.set(holder, { items: null }, { allowedOrigins: ClassInfo.typedOrigins }), false);
});

test("IsEqual decides what changed: a difference inside Carbon's tolerance is no change", () =>
{
  const holder = new Holder();
  const first = leaf("a", 1);
  holder.items.push(first);

  const nudged = 1 + 1e-7;
  assert.equal(CjsGraph.valueIsEqual(1, nudged, float), true);
  assert.equal(CjsGraph.set(first, { weight: nudged }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(CjsGraph.set(holder, { items: [ { weight: nudged } ] }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(holder.items[0], first);
  assert.notEqual(CjsGraph.set(first, { weight: 1.5 }, { allowedOrigins: ClassInfo.typedOrigins }), false);
});

test("a list comparison validates the values it reads", () =>
{
  const holder = new Holder();
  holder.items.push(leaf("a"));

  assert.throws(() => CjsGraph.set(holder, { items: [ { weight: "heavy" } ] }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value for graph member: GraphValueLeaf.weight/);
});

test("structure list rows reuse their position, and record what changed", () =>
{
  const holder = new Holder();
  const row = new Row();
  holder.rows.push(row);

  assert.equal(CjsGraph.set(holder, { rows: [ { value: 0 } ] }, { allowedOrigins: ClassInfo.typedOrigins }), false);

  const changes = CjsGraph.set(holder, { rows: [ { value: 5 }, { value: 6 } ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(holder.rows[0], row);
  assert.equal(row.value, 5);
  assert.equal(holder.rows[1].constructor, Row);
  assert.deepEqual(changes, { rows: [ row, holder.rows[1] ] });

  CjsGraph.set(holder, { rows: [ { value: 5 } ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(holder.rows.length, 1);
});

test("an embedded object keeps its identity, ignores null and copies a live object by value", () =>
{
  class Embed
  {
    row = new Row();
    empty = null;
  }
  meta.decorateField(Embed, "row", type.rawStruct("GraphValueRow"));
  meta.decorateField(Embed, "empty", type.rawStruct("GraphValueRow"));
  meta.define({
    name: "GraphValueEmbedSet",
    members: [
      [ meta.ATTR, "row", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "empty", meta.READWRITE | meta.PERSIST ]
    ]
  })(Embed);

  const embed = new Embed(), row = embed.row;
  assert.deepEqual(CjsGraph.set(embed, { row: { value: 3 } }, { allowedOrigins: ClassInfo.typedOrigins }), { row: { value: 3 } });
  assert.equal(embed.row, row);
  assert.equal(CjsGraph.set(embed, { row: null }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(embed.row, row);

  const live = new Row();
  live.value = 8;
  CjsGraph.set(embed, { row: live }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(embed.row, row);
  assert.equal(row.value, 8);

  CjsGraph.set(embed, { empty: { value: 1 } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(embed.empty.constructor, Row);

  assert.throws(() => CjsGraph.set(embed, { row: { _type: "GraphValueLeaf" } }, { allowedOrigins: ClassInfo.typedOrigins }), /Expected GraphValueRow/);
});

test("forward _refs fill rows by value, chain through waiting rows, and record the rows", () =>
{
  class Rows
  {
    source = null;
    rows = [];
    more = [];
  }
  meta.decorateField(Rows, "rows", type.object.embed.array("GraphValueRow"));
  meta.decorateField(Rows, "more", type.object.embed.array("GraphValueRow"));
  meta.decorateField(Rows, "source", type.object.ref("GraphValueRow"));
  meta.define({
    name: "GraphValueRows",
    members: [
      [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "more", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "source", meta.READWRITE | meta.PERSIST ]
    ]
  })(Rows);

  const object = new Rows();
  const held = new Row();
  object.rows.push(held);

  const changes = CjsGraph.set(object, {
    rows: [ { _ref: 4 } ],
    more: [ { _id: 9, value: 1 }, { _ref: 4 } ],
    source: { _id: 4, value: 7 }
  }, { allowedOrigins: ClassInfo.typedOrigins });

  assert.equal(object.rows[0], held, "the held row is filled, not replaced");
  assert.equal(held.value, 7);
  assert.notEqual(object.rows[0], object.source, "a row is a value: it is copied, never aliased");
  assert.equal(object.more[1].value, 7);
  assert.equal(changes.rows[0], held);

  // A row waiting on a row that is itself waiting fills after it.
  const chained = new Rows();
  CjsGraph.set(chained, {
    rows: [ { _ref: 1 } ],
    more: [ { _id: 1, _ref: 2 } ],
    source: { _id: 2, value: 3 }
  }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(chained.more[0].value, 3);
  assert.equal(chained.rows[0].value, 3, "the waiter on a waiter sees the final value");

  // The same chain, the other way round in the pending order.
  const reversed = new Rows();
  CjsGraph.set(reversed, {
    more: [ { _id: 1, _ref: 2 } ],
    rows: [ { _ref: 1 } ],
    source: { _id: 2, value: 3 }
  }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(reversed.rows[0].value, 3);

  assert.throws(() => CjsGraph.set(new Rows(), { rows: [ { _ref: 8 } ] }, { allowedOrigins: ClassInfo.typedOrigins }), /Unresolved _ref: 8/);
  assert.throws(() => CjsGraph.from(Rows, { rows: [ { _ref: 8 } ], source: { _id: 8, _type: "GraphValueLeaf" } }, { allowedOrigins: ClassInfo.typedOrigins }), /not assignable/);
});

test("a forward _ref on an embedded member fills it, keeping its identity", () =>
{
  class Embed
  {
    row = new Row();
    empty = null;
    source = null;
  }
  meta.decorateField(Embed, "row", type.rawStruct("GraphValueRow"));
  meta.decorateField(Embed, "empty", type.rawStruct("GraphValueRow"));
  meta.decorateField(Embed, "source", type.object.ref("GraphValueRow"));
  meta.define({
    name: "GraphValueEmbedForward",
    members: [
      [ meta.ATTR, "row", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "empty", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "source", meta.READWRITE | meta.PERSIST ]
    ]
  })(Embed);

  const embed = new Embed(), row = embed.row;
  const changes = CjsGraph.set(embed, { row: { _ref: 6 }, empty: { _ref: 6 }, source: { _id: 6, value: 2 } }, { allowedOrigins: ClassInfo.typedOrigins });

  assert.equal(embed.row, row);
  assert.equal(row.value, 2);
  assert.equal(embed.empty.value, 2);
  assert.notEqual(embed.empty, embed.source);
  assert.equal(changes.row, row);
  assert.equal(changes.empty, embed.empty);
});

test("from creates declared and tagged classes; an unknown class is an error", () =>
{
  const object = CjsGraph.from(Leaf, { name: "a", position: [ 1, 2, 3 ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(object.constructor, Leaf);
  assert.equal(object.position.constructor, Float32Array);

  assert.equal(CjsGraph.from("GraphValueLeaf", {}, { allowedOrigins: ClassInfo.typedOrigins }).constructor, Leaf);
  assert.equal(CjsGraph.from(null, { _type: "GraphValueSpecial" }, { allowedOrigins: ClassInfo.typedOrigins }).constructor, Special);
  assert.equal(CjsGraph.from(Leaf, { _type: "GraphValueSpecial" }, { allowedOrigins: ClassInfo.typedOrigins }).constructor, Special);
  assert.equal(CjsGraph.from(Leaf, null, { allowedOrigins: ClassInfo.typedOrigins }).constructor, Leaf);

  assert.throws(() => CjsGraph.from(null, {}, { allowedOrigins: ClassInfo.typedOrigins }), /names no class/);
  assert.throws(() => CjsGraph.from(null, { _type: "GraphValueNothing" }, { allowedOrigins: ClassInfo.typedOrigins }), /Unknown graph class: GraphValueNothing/);
  assert.throws(() => CjsGraph.from(Leaf, { _type: "GraphValueRow" }, { allowedOrigins: ClassInfo.typedOrigins }), /not assignable/);
  assert.throws(() => CjsGraph.from(Holder, { items: [ { _type: "GraphValueNothing" } ] }, { allowedOrigins: ClassInfo.typedOrigins }), /Unknown graph class/);
});

test("shared references, cycles and forward references rebuild the same topology", () =>
{
  class Node
  {
    name = "";
    next = null;
    friend = null;
  }
  meta.decorateField(Node, "name", type.string);
  meta.decorateField(Node, "next", type.object.ref("GraphValueSetNode"));
  meta.decorateField(Node, "friend", type.object.ref("GraphValueSetNode"));
  meta.define({
    name: "GraphValueSetNode",
    members: [
      [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "next", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "friend", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);

  const ring = CjsGraph.from(Node, { _id: 1, name: "a", next: { name: "b", next: { _ref: 1 } } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(ring.next.next, ring);

  const forward = CjsGraph.from(Node, { name: "a", next: { _ref: 2 }, friend: { _id: 2, name: "b" } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(forward.next, forward.friend);
  assert.equal(forward.next.name, "b");

  const shared = leaf("shared");
  const holder = new Holder();
  holder.child = shared;
  holder.items.push(shared, leaf("own"));
  const built = CjsGraph.from(Holder, CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true }), { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(built.items[0], built.child);
  assert.notEqual(built.items[1], built.child);

  const list = CjsGraph.from(Holder, { items: [ { _ref: 3 }, { name: "x" } ], child: { _id: 3, name: "later" } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(list.items[0], list.child);

  assert.throws(() => CjsGraph.from(Node, { next: { _ref: 9 } }, { allowedOrigins: ClassInfo.typedOrigins }), /Unresolved _ref: 9/);
  assert.throws(() => CjsGraph.from(Holder, { child: { _ref: 1 }, other: { _id: 1, _type: "GraphValueRow" } }, { allowedOrigins: ClassInfo.typedOrigins }), /not assignable/);
});

test("a forward reference is in the change record, nested through its parents", () =>
{
  const holder = new Holder();
  holder.items.push(leaf("old"));

  const changes = CjsGraph.set(holder, {
    child: { _ref: 5 },
    items: [ { _ref: 5 } ],
    other: { _id: 5, _type: "GraphValueLeaf", name: "target" }
  }, { allowedOrigins: ClassInfo.typedOrigins });

  assert.equal(holder.child, holder.other);
  assert.equal(holder.items[0], holder.other);
  assert.equal(changes.child, holder.other);
  assert.equal(changes.items[0], holder.other);
  assert.equal(changes.other, holder.other);
});

test("copyOverride shares what it returns, as Copier's m_override does, and the rest is copied", () =>
{
  const shared = leaf("shared");
  const copied = leaf("copied");
  const holder = new Holder();
  holder.child = shared;
  holder.items.push(shared, copied);

  const asked = [];
  const copyOverride = object =>
  {
    asked.push(object.name);
    if (object === shared) return object;
  };

  const clone = CjsGraph.clone(holder, { allowedOrigins: ClassInfo.typedOrigins, copyOverride });
  assert.equal(clone.child, shared, "held by reference, not copied");
  assert.equal(clone.items[0], shared);
  assert.notEqual(clone.items[1], copied);
  assert.equal(clone.items[1].name, "copied");
  assert.deepEqual(asked, [ "shared", "shared", "copied" ], "asked at every sight, as CopyTo does");

  const target = new Holder();
  assert.notEqual(CjsGraph.copy(holder, target, { allowedOrigins: ClassInfo.typedOrigins, copyOverride }), false);
  assert.equal(target.child, shared);

  const failing = () => { throw new Error("override failed"); };
  assert.throws(() => CjsGraph.clone(holder, { allowedOrigins: ClassInfo.typedOrigins, copyOverride: failing }), /override failed/);

  // Without the option nothing outside the source is shared.
  assert.notEqual(CjsGraph.clone(holder, { allowedOrigins: ClassInfo.typedOrigins }).child, shared);
});

test("values mode leaves _type as data and needs no class", () =>
{
  const values = { _type: "NoSuchClass", _id: 1, list: [ { _ref: 1 }, null ], data: new Float32Array([ 1 ]) };
  const plain = CjsGraph.from(null, values, { valuesMode: true });

  assert.deepEqual(plain, { _type: "NoSuchClass", _id: 1, list: [ { _ref: 1 }, null ], data: [ 1 ] });
  assert.notEqual(plain.list, values.list);
  assert.throws(() => CjsGraph.from(null, { live: leaf("x") }, { valuesMode: true }), /values mode/);
});

test("clone rebuilds a separate graph, and copy writes into a target, keeping identity", () =>
{
  const shared = leaf("shared", 3);
  shared.position.set([ 1, 2, 3 ]);
  const holder = new Holder();
  holder.name = "h";
  holder.child = shared;
  holder.other = new Special();
  holder.items.push(shared);
  holder.rows.push(new Row());

  const clone = CjsGraph.clone(holder, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(clone.constructor, Holder);
  assert.deepEqual(CjsGraph.get(clone, { allowedOrigins: ClassInfo.typedOrigins, full: true }), CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true }));
  assert.notEqual(clone.child, shared);
  assert.equal(clone.items[0], clone.child, "sharing inside the graph is kept");
  assert.equal(clone.other.constructor, Special);
  assert.notEqual(clone.child.position, shared.position);

  const target = new Holder();
  const items = target.items;
  const changes = CjsGraph.copy(holder, target, { allowedOrigins: ClassInfo.typedOrigins });
  assert.notEqual(changes, false);
  assert.equal(target.items, items);
  assert.equal(target.name, "h");
  assert.notEqual(target.child, shared);
  assert.equal(target.items[0], target.child);
});

test("clone and copy replace a constructor's vector rows like Copier, and from assigns them", async t =>
{
  class Seeded
  {
    rows = [ Object.assign(new Row(), { value: 10 }), Object.assign(new Row(), { value: 20 }) ];
  }
  meta.decorateField(Seeded, "rows", type.object.embed.array("GraphValueRow"));
  meta.define({
    name: "GraphCloneSeededRows",
    members: [
      [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ]
    ]
  })(Seeded);

  for (const values of [ [], [ 10, 20 ], [ 7, 8, 9 ] ])
  {
    await t.test(`source rows ${JSON.stringify(values)}`, () =>
    {
      const source = new Seeded();
      source.rows = values.map(value => Object.assign(new Row(), { value }));
      const bag = CjsGraph.get(source, { allowedOrigins: ClassInfo.typedOrigins, full: true });
      const loaded = CjsGraph.from(Seeded, bag, { allowedOrigins: ClassInfo.typedOrigins });
      // A ported std::vector is assigned whole; the append on load is a structure list's (CE-240, graph-handlers.test.js).
      assert.deepEqual(loaded.rows.map(row => row.value), values);

      // Copier.cpp:37-40, 194-197 reaches BlueStructureList.h:185-195: vector assignment, not append.
      const copied = new Seeded();
      CjsGraph.copy(source, copied, { allowedOrigins: ClassInfo.typedOrigins });
      assert.deepEqual(copied.rows.map(row => row.value), values);

      const cloned = CjsGraph.clone(source, { allowedOrigins: ClassInfo.typedOrigins });
      assert.deepEqual(cloned.rows.map(row => row.value), values);
      assert.deepEqual(CjsGraph.get(cloned, { allowedOrigins: ClassInfo.typedOrigins, full: true }), CjsGraph.get(copied, { allowedOrigins: ClassInfo.typedOrigins, full: true }));
      assert.notEqual(cloned.rows, source.rows);
      for (let i = 0; i < source.rows.length; i++) assert.notEqual(cloned.rows[i], source.rows[i]);
      assert.deepEqual(CjsGraph.clone(cloned, { allowedOrigins: ClassInfo.typedOrigins }).rows.map(row => row.value), values, "repeated cloning does not accumulate defaults");
      if (cloned.rows.length) cloned.rows[0].value = 99;
      assert.deepEqual(source.rows.map(row => row.value), values, "source rows remain independent");
    });
  }
});

test("ICjsGraphRoot forwards every operation and holds per-object state", () =>
{
  class Rooted extends ICjsGraphRoot
  {
    name = "";
    weight = 1;
  }
  class Derived extends Rooted {}
  meta.decorateField(Rooted, "name", type.string);
  meta.decorateField(Rooted, "weight", type.float32);
  meta.define({
    name: "GraphValueRooted",
    members: [
      [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ]
    ]
  })(Rooted);
  meta.define({ name: "GraphValueRootedDerived", chainTo: Rooted })(Derived);

  const object = Rooted.from({ name: "a" }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(object.constructor, Rooted);
  assert.equal(object.__cjs, null);
  assert.deepEqual(object.GetValues({ allowedOrigins: ClassInfo.typedOrigins, full: true }), { name: "a", weight: 1 });
  assert.deepEqual(object.SetValues({ weight: 2, name: "b" }, { allowedOrigins: ClassInfo.typedOrigins }), { weight: 2, name: "b" });
  assert.equal(object.SetValues({ name: "b" }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(object.CommitValues(), undefined);
  assert.equal(object.CommitValues("name"), undefined);
  for (const gone of [ "GetValue", "SetValue", "UpdateValues", "Copy", "Clone" ]) assert.equal(gone in object, false, `${gone} is gone`);

  // The state is no member: values leave it out, and a clone or a copy starts with none.
  const state = CjsGraph.getState(object);
  assert.equal("__cjs" in object.GetValues({ allowedOrigins: ClassInfo.typedOrigins, full: true }), false);

  const clone = object.CloneValues({ allowedOrigins: ClassInfo.typedOrigins });
  assert.notEqual(clone, object);
  assert.equal(clone.__cjs, null);
  assert.deepEqual(clone.GetValues({ allowedOrigins: ClassInfo.typedOrigins, full: true }), object.GetValues({ allowedOrigins: ClassInfo.typedOrigins, full: true }));

  const target = new Rooted();
  assert.deepEqual(target.CopyValues(object, { allowedOrigins: ClassInfo.typedOrigins }), { name: "b", weight: 2 });
  assert.equal(target.__cjs, null);
  assert.equal(object.__cjs, state);

  const visited = [];
  assert.equal(object.Traverse(visited.push.bind(visited)), 1);
  assert.equal(visited[0], object);
});

test("a class static is the graph's door with one check: exactly that class, and a matching _type", () =>
{
  class Base extends ICjsGraphRoot { name = ""; }
  class Derived extends Base {}
  meta.decorateField(Base, "name", type.string);
  meta.define({
    name: "GraphDoorBase",
    members: [
      [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ]
    ]
  })(Base);
  meta.define({ name: "GraphDoorDerived", chainTo: Base })(Derived);
  const base = Base.from({ name: "a" }, { allowedOrigins: ClassInfo.typedOrigins }), derived = Derived.from({ name: "d", _type: "GraphDoorDerived" }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(derived.constructor, Derived);

  assert.deepEqual(Base.get(base, { allowedOrigins: ClassInfo.typedOrigins, full: true }), CjsGraph.get(base, { allowedOrigins: ClassInfo.typedOrigins, full: true }));
  assert.deepEqual(Base.set(base, { name: "b" }, { allowedOrigins: ClassInfo.typedOrigins }), { name: "b" });
  assert.equal(Base.set(base, { name: "b", _type: "GraphDoorBase" }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  const clone = Base.clone(base, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(clone.constructor, Base);
  assert.equal(clone.name, "b");
  assert.deepEqual(Base.copy(base, new Base(), { allowedOrigins: ClassInfo.typedOrigins }), { name: "b" });

  for (const refused of [
    () => Base.get(derived, { allowedOrigins: ClassInfo.typedOrigins }), () => Base.set(derived, { name: "x" }, { allowedOrigins: ClassInfo.typedOrigins }), () => Base.clone(derived, { allowedOrigins: ClassInfo.typedOrigins }),
    () => Base.copy(derived, new Base(), { allowedOrigins: ClassInfo.typedOrigins }), () => Base.copy(base, new Derived(), { allowedOrigins: ClassInfo.typedOrigins }), () => Base.get(null, { allowedOrigins: ClassInfo.typedOrigins }), () => Derived.get(base, { allowedOrigins: ClassInfo.typedOrigins })
  ]) assert.throws(refused, /takes exactly its own class/);
  for (const refused of [ () => Base.from({ _type: "GraphDoorDerived" }, { allowedOrigins: ClassInfo.typedOrigins }), () => Base.set(base, { _type: "GraphDoorDerived" }, { allowedOrigins: ClassInfo.typedOrigins }) ])
    assert.throws(refused, /takes values of its own class, not _type GraphDoorDerived/);
  assert.equal(derived.name, "d", "a refused write changes nothing");

  // The graph's own doors take any registered object.
  assert.deepEqual(CjsGraph.get(derived, { allowedOrigins: ClassInfo.typedOrigins, full: true }), { name: "d" });
});

test("an interface a definition names counts as assignable, without inheritance", () =>
{
  class Contract {}
  class Mapped {}
  class Unmapped {}
  class Holds
  {
    held = null;
  }
  meta.define({ name: "GraphValueContract" })(Contract);
  meta.define({ name: "GraphValueMapped", interfaces: [ Contract ] })(Mapped);
  meta.define({ name: "GraphValueUnmapped" })(Unmapped);
  meta.decorateField(Holds, "held", type.object.ref("GraphValueContract"));
  meta.define({
    name: "GraphValueHolds",
    members: [
      [ meta.ATTR, "held", meta.READWRITE | meta.PERSIST ]
    ]
  })(Holds);

  const holds = new Holds();
  holds.held = new Mapped();
  assert.deepEqual(CjsGraph.get(holds, { allowedOrigins: ClassInfo.typedOrigins, full: true, typeTags: true }).held, { _type: "GraphValueMapped" });

  holds.held = new Unmapped();
  assert.throws(() => CjsGraph.get(holds, { allowedOrigins: ClassInfo.typedOrigins, full: true }), /not assignable/);
});

test("a list of values reads, writes and compares through its item handler", () =>
{
  class Transforms
  {
    transforms = [ new Float32Array(3) ];
    names = [];
  }
  meta.decorateField(Transforms, "transforms", type.list("vec3"));
  meta.decorateField(Transforms, "names", type.list("string"));
  meta.define({
    name: "GraphValueTransforms",
    members: [
      [ meta.ATTR, "transforms", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "names", meta.READWRITE | meta.PERSIST ]
    ]
  })(Transforms);

  const object = new Transforms(), first = object.transforms[0];

  assert.deepEqual(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins, full: true }), { transforms: [ [ 0, 0, 0 ] ], names: [] });
  assert.equal(CjsGraph.set(object, { transforms: [ [ 0, 0, 0 ] ], names: [] }, { allowedOrigins: ClassInfo.typedOrigins }), false);

  const changes = CjsGraph.set(object, { transforms: [ [ 1, 2, 3 ], [ 4, 5, 6 ] ], names: [ "a" ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(changes, { transforms: [ [ 1, 2, 3 ], [ 4, 5, 6 ] ], names: [ "a" ] });
  assert.equal(object.transforms[0], first, "element storage is kept");
  assert.equal(object.transforms[1].constructor, Float32Array);

  CjsGraph.set(object, { transforms: [ [ 1, 2, 3 ] ], names: [ null ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(object.transforms.length, 1);
  assert.equal(object.names[0], null);

  assert.throws(() => CjsGraph.set(object, { names: [ 1 ] }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
  assert.throws(() => CjsGraph.set(object, { names: "a" }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
});

test("a Map of objects behaves as a list keyed by name", () =>
{
  class Named
  {
    entries = new Map();
    other = null;
  }
  meta.decorateField(Named, "entries", type.map("GraphValueLeaf"));
  meta.decorateField(Named, "other", type.object.ref("GraphValueLeaf"));
  meta.define({
    name: "GraphValueNamed",
    members: [
      [ meta.ATTR, "entries", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "other", meta.READWRITE | meta.PERSIST ]
    ]
  })(Named);

  const object = new Named(), entries = object.entries, stays = leaf("stays");
  entries.set("a", stays);
  entries.set("gone", leaf("gone"));

  assert.deepEqual(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins, full: true }).entries.a.name, "stays");
  assert.equal(CjsGraph.traverse(object, () => {}), 3);

  const changes = CjsGraph.set(object, { entries: { a: stays, b: { name: "new" } } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(object.entries, entries, "the Map keeps its identity");
  assert.equal(entries.get("a"), stays);
  assert.equal(entries.get("b").name, "new");
  assert.equal(entries.has("gone"), false);
  assert.equal(changes.entries.b, entries.get("b"));

  assert.equal(CjsGraph.set(object, { entries: { a: stays, b: entries.get("b") } }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(CjsGraph.set(object, { entries: CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins, full: true }).entries }, { allowedOrigins: ClassInfo.typedOrigins }), false);

  const forward = CjsGraph.set(object, { entries: { c: { _ref: 4 } }, other: { _id: 4, name: "later" } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(entries.get("c"), object.other);
  assert.equal(forward.entries.c, object.other);

  const idMap = new Map();
  const mapped = CjsGraph.set(object, { entries: { d: leaf("d") } }, { allowedOrigins: ClassInfo.typedOrigins, idMap });
  assert.equal(idMap.get(mapped.entries.d._ref), entries.get("d"));

  assert.deepEqual(CjsGraph.set(object, { entries: null }, { allowedOrigins: ClassInfo.typedOrigins }), { entries: {} });
  assert.equal(object.entries, entries);
  assert.equal(entries.size, 0);
  assert.throws(() => CjsGraph.set(object, { entries: [] }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
});

test("a comparison reaching a Map inside a list reads the Map's own declared type", () =>
{
  class Inner
  {
    entries = new Map();
  }
  class Outer
  {
    inners = [];
  }
  meta.decorateField(Inner, "entries", type.map("GraphValueRow"));
  meta.define({
    name: "GraphValueInner",
    members: [
      [ meta.ATTR, "entries", meta.READWRITE | meta.PERSIST ]
    ]
  })(Inner);
  meta.decorateField(Outer, "inners", type.list("GraphValueInner"));
  meta.define({
    name: "GraphValueOuter",
    members: [
      [ meta.ATTR, "inners", meta.READWRITE | meta.PERSIST ]
    ]
  })(Outer);

  const outer = new Outer(), inner = new Inner();
  inner.entries.set("a", new Row());
  outer.inners.push(inner);

  assert.equal(CjsGraph.set(outer, CjsGraph.get(outer, { full: true })), false);
  assert.equal(outer.inners[0], inner);
});

test("a list holding a stored NaN is not called equal", () =>
{
  const holder = new Holder();
  const first = leaf("a");
  first.position[0] = NaN;
  holder.items.push(first);

  assert.notEqual(CjsGraph.set(holder, { items: [ { name: "a", position: [ 1, 2, 3 ] } ] }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(holder.items[0].position[0], 1);
});

test("with an idMap the record holds _ref, the map holds the objects, and the record replays", () =>
{
  const live = leaf("live");
  const idMap = new Map();
  const holder = new Holder();

  const changes = CjsGraph.set(holder, { child: live, items: [ live, { name: "made" }, null ], rows: [ { value: 1 } ] }, { allowedOrigins: ClassInfo.typedOrigins, idMap });

  const liveId = changes.child._ref;
  assert.deepEqual(Object.keys(changes.child), [ "_ref" ]);
  assert.equal(idMap.get(liveId), live);
  assert.deepEqual(changes.items[0], { _ref: liveId }, "one object has one id");
  assert.equal(idMap.get(changes.items[1]._ref), holder.items[1]);
  assert.equal(changes.items[2], null);
  assert.equal(idMap.get(changes.rows[0]._ref), holder.rows[0]);
  assert.equal(holder.items[0], live, "the graph itself still holds objects");
  assert.equal(JSON.stringify(changes).includes("position"), false, "the record is plain data");

  const replay = new Holder();
  assert.notEqual(CjsGraph.set(replay, { child: changes.child, items: changes.items.slice(0, 2) }, { allowedOrigins: ClassInfo.typedOrigins, idMap }), false);
  assert.equal(replay.child, live);
  assert.equal(replay.items[1], holder.items[1]);
});

test("an idMap is the _id table: its entries resolve _ref, and new ids avoid every known one", () =>
{
  const known = leaf("known");
  const idMap = new Map([ [ 1, known ] ]);
  const holder = new Holder();

  // _ref 1 resolves from the map; the record reuses its id rather than adding one.
  assert.deepEqual(CjsGraph.set(holder, { child: { _ref: 1 } }, { allowedOrigins: ClassInfo.typedOrigins, idMap }), { child: { _ref: 1 } });
  assert.equal(holder.child, known);
  assert.equal(idMap.size, 1);

  // A forward reference and a value's own _id: the new id is taken after both are read.
  const live = leaf("live");
  const other = new Holder();
  const changes = CjsGraph.set(other, { child: live, other: { _ref: 2 }, first: { _id: 2, name: "named" } }, { allowedOrigins: ClassInfo.typedOrigins, idMap });
  assert.equal(idMap.get(2), other.slots[0]);
  assert.deepEqual(changes.other, { _ref: 2 });
  assert.equal(idMap.get(changes.child._ref), live);
  assert.notEqual(changes.child._ref, 1);
  assert.notEqual(changes.child._ref, 2);
});

// Objects that record what they are told, in one shared order.
const log = [];

class Watched
{
  name = "";
  weight = 1;
  quiet = 0;
  child = null;
  items = [];

  OnModified(member) { log.push([ "OnModified", this.name, member ]); }
}

class Started extends Watched
{
  Initialize() { log.push([ "Initialize", this.name ]); }
}

class Bare
{
  value = 0;
}

const NOTIFIED = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST | EDITFLAGS.NOTIFY;

meta.decorateField(Watched, "name", type.string);
meta.decorateField(Watched, "weight", type.float32);
meta.decorateField(Watched, "quiet", type.float32);
meta.decorateField(Watched, "child", type.object.ref("GraphWatched"));
meta.decorateField(Watched, "items", type.list("GraphWatched"));
meta.define({
  name: "GraphWatched",
  interfaces: [ INotify ],
  members: [
    [ meta.ATTR, "name", NOTIFIED ],
    [ meta.ATTR, "weight", NOTIFIED ],
    [ meta.ATTR, "quiet", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "child", NOTIFIED ],
    [ meta.ATTR, "items", NOTIFIED ]
  ]
})(Watched);
meta.define({ name: "GraphStarted", chainTo: Watched, interfaces: [ IInitialize, INotify ] })(Started);
meta.decorateField(Bare, "value", type.float32);
meta.define({
  name: "GraphBare",
  members: [
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})(Bare);

function watched(name)
{
  const object = new Watched();
  object.name = name;
  return object;
}

function started(name)
{
  const object = new Started();
  object.name = name;
  return object;
}

function told(run)
{
  log.length = 0;
  run();
  return log.slice();
}

test("set fires OnModified per changed NOTIFY member, and an equal or quiet member is not told", () =>
{
  const object = watched("a");

  assert.deepEqual(told(() => CjsGraph.set(object, { weight: 2, quiet: 3 }, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "OnModified", "a", "weight" ] ]);
  assert.deepEqual(told(() => CjsGraph.set(object, { weight: 2, quiet: 3 }, { allowedOrigins: ClassInfo.typedOrigins })), []);
  assert.deepEqual(told(() => CjsGraph.set(object, { name: "b", weight: 4 }, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "OnModified", "b", "name" ], [ "OnModified", "b", "weight" ] ]);
});

test("set never calls Initialize, even on a class that has one", () =>
{
  const object = started("a");

  assert.deepEqual(told(() => CjsGraph.set(object, { weight: 2 }, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "OnModified", "a", "weight" ] ]);
});

test("AreEqual decides what a live set reports: inside Carbon's tolerance is no change, though it is written", () =>
{
  const object = watched("a");

  assert.equal(CjsGraph.set(object, { weight: 1 + 1e-7 }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(object.weight, Math.fround(1 + 1e-7));
  assert.notEqual(CjsGraph.set(object, { weight: 1.5 }, { allowedOrigins: ClassInfo.typedOrigins }), false);
});

test("skipEquality writes and records every value, and skipEvents tells nothing", () =>
{
  const object = watched("a");

  assert.deepEqual(CjsGraph.set(object, { weight: 1 }, { allowedOrigins: ClassInfo.typedOrigins, skipEquality: true, skipEvents: true }), { weight: 1 });
  assert.deepEqual(told(() => CjsGraph.set(object, { weight: 1 + 1e-7 }, { allowedOrigins: ClassInfo.typedOrigins, skipEquality: true })), [ [ "OnModified", "a", "weight" ] ]);
  assert.equal(object.weight, Math.fround(1 + 1e-7));

  assert.deepEqual(told(() => CjsGraph.set(object, { weight: 5 }, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true })), []);
  assert.equal(object.weight, 5);
});

test("a nested set is the child's own: the owner hears only of its own members", () =>
{
  const owner = watched("owner"), child = owner.child = watched("child");

  const changes = CjsGraph.set(owner, { name: "renamed", child: { weight: 5 } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(changes, { name: "renamed", child: { weight: 5 } });

  owner.name = "owner";
  child.weight = 1;
  assert.deepEqual(told(() => CjsGraph.set(owner, { child: { weight: 5 } }, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "OnModified", "child", "weight" ] ]);

  child.weight = 1;
  assert.deepEqual(told(() => CjsGraph.set(owner, { name: "x", child: { weight: 5 } }, { allowedOrigins: ClassInfo.typedOrigins })), [
    [ "OnModified", "child", "weight" ],
    [ "OnModified", "x", "name" ]
  ]);

  const live = watched("live");
  assert.deepEqual(told(() => CjsGraph.set(owner, { child: live }, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "OnModified", "x", "child" ] ]);
});

test("nothing is told before references resolve, and a failure tells nothing", () =>
{
  const object = watched("a");

  let seen = "unset";
  object.OnModified = () => { seen = object.child; };
  CjsGraph.set(object, { child: { _ref: 3 }, items: [ { _id: 3, name: "later" } ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(seen, object.items[0], "the forward reference is in place when it is told");

  assert.deepEqual(told(() =>
  {
    assert.throws(() => CjsGraph.set(watched("b"), { weight: 2, child: { _ref: 9 } }, { allowedOrigins: ClassInfo.typedOrigins }), /Unresolved _ref: 9/);
  }), []);
});

test("from writes every value with no comparison, including a value inside tolerance", () =>
{
  const object = CjsGraph.from(Watched, { weight: 1 + 1e-7, quiet: 1e-7 }, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true });

  assert.equal(object.weight, Math.fround(1 + 1e-7));
  assert.equal(object.quiet, Math.fround(1e-7));

  const zero = CjsGraph.from(Bare, { value: -0 }, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true });
  assert.equal(Object.is(zero.value, -0), true, "the authored value is kept");
});

test("from gives Initialize once if the class has it, otherwise OnModified per NOTIFY member", () =>
{
  assert.deepEqual(told(() => CjsGraph.from(Started, { name: "a", weight: 2 }, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "Initialize", "a" ] ]);
  assert.deepEqual(told(() => CjsGraph.from(Watched, { name: "a", quiet: 2, weight: 2 }, { allowedOrigins: ClassInfo.typedOrigins })), [
    [ "OnModified", "a", "name" ],
    [ "OnModified", "a", "weight" ]
  ]);
  assert.deepEqual(told(() => CjsGraph.from(Started, { name: "a" }, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true })), []);
});

test("from completes children first, and a cycle completes each object once", () =>
{
  const order = told(() => CjsGraph.from(Started, {
    _id: 1, name: "owner", child: { _type: "GraphStarted", name: "child", child: { _ref: 1 } }
  }, { allowedOrigins: ClassInfo.typedOrigins }));

  assert.deepEqual(order, [ [ "Initialize", "child" ], [ "Initialize", "owner" ] ]);
});

test("a described reference under a created owner is initialized, and initialize: false withholds both", () =>
{
  class Owner extends Started
  {
    child = started("held");
  }
  meta.define({ name: "GraphOwner", chainTo: Started, interfaces: [ IInitialize, INotify ] })(Owner);

  assert.deepEqual(told(() => CjsGraph.from(Owner, { name: "owner", child: { _type: "GraphStarted", name: "new", quiet: 1 } }, { allowedOrigins: ClassInfo.typedOrigins })), [
    [ "Initialize", "new" ],
    [ "Initialize", "owner" ]
  ]);

  // One flag for created and read-into objects, as Carbon's m_doInitialize (DictReader.cpp:83-92, 143-152); an
  // IInitialize class is told nothing per member (:163-169).
  assert.deepEqual(told(() => CjsGraph.from(Owner, { name: "owner", child: { _type: "GraphStarted", name: "held", weight: 3 } }, { allowedOrigins: ClassInfo.typedOrigins, initialize: false })), []);
});

test("copy writes every member and reports a change by AreEqual, as set does", () =>
{
  const source = watched("a"), target = watched("a");

  // Carbon's Copier skips only identical bytes (memcmp, Copier.cpp:170-180), so it would report this one; ours writes it
  // and AreEqual's 1e-6 tolerance calls it unchanged.
  source.weight = 1 + 1e-7;
  assert.deepEqual(told(() => CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins })), []);
  assert.equal(target.weight, Math.fround(1 + 1e-7));
  source.weight = 2;
  assert.deepEqual(told(() => CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "OnModified", "a", "weight" ] ]);
});

test("copy gives Initialize at the end on a target that has it, even an existing one, with no OnModified", () =>
{
  const source = started("a"), target = started("b");

  assert.deepEqual(told(() => CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "Initialize", "a" ] ]);
  assert.deepEqual(told(() => CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "Initialize", "a" ] ], "Copier always initialises");
});

test("copy makes a new object for a reference and rebuilds a list, as Copier does", () =>
{
  const source = watched("a"), target = watched("a");
  const held = target.child = watched("held"), items = target.items;
  source.child = watched("held");
  source.items.push(watched("item"));
  target.items.push(watched("item"));

  const inList = target.items[0];
  CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true });

  assert.notEqual(target.child, held);
  assert.notEqual(target.child, source.child);
  assert.equal(target.items, items);
  assert.notEqual(target.items[0], inList);
  assert.notEqual(target.items[0], source.items[0]);
});

test("copy and clone write PERSIST members only, and clone creates", () =>
{
  class Persisted
  {
    kept = 1;
    runtime = 2;
  }
  meta.decorateField(Persisted, "kept", type.float32);
  meta.decorateField(Persisted, "runtime", type.float32);
  meta.define({
    name: "GraphPersisted",
    members: [
      [ meta.ATTR, "kept", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "runtime", meta.READWRITE ]
    ]
  })(Persisted);

  const source = new Persisted();
  source.kept = 5;
  source.runtime = 6;

  assert.equal(CjsGraph.clone(source, { allowedOrigins: ClassInfo.typedOrigins }).runtime, 2);
  const target = new Persisted();
  CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(target.kept, 5);
  assert.equal(target.runtime, 2);
});

test("UpdateValues with names fires OnModified for those NOTIFY members on that object only", () =>
{
  const owner = watched("owner"), child = owner.child = watched("child");

  assert.deepEqual(told(() => CjsGraph.commitValues(owner, "weight")), [ [ "OnModified", "owner", "weight" ] ]);
  assert.deepEqual(told(() => CjsGraph.commitValues(owner, [ "name", "quiet" ])), [ [ "OnModified", "owner", "name" ] ]);
  assert.deepEqual(told(() => CjsGraph.commitValues(child, "weight")), [ [ "OnModified", "child", "weight" ] ]);
  assert.throws(() => CjsGraph.commitValues(owner, "nothing"), /Unknown graph member/);
  assert.deepEqual(told(() => CjsGraph.commitValues(owner, [ "nothing", "weight" ], { skipValidation: true })),
    [ [ "OnModified", "owner", "weight" ] ], "skipValidation skips unknown names");
});

test("UpdateValues notifies in member-table order, and with no names every NOTIFY member", () =>
{
  const owner = watched("owner");

  assert.deepEqual(told(() => CjsGraph.commitValues(owner, [ "weight", "name" ])),
    [ [ "OnModified", "owner", "name" ], [ "OnModified", "owner", "weight" ] ]);
  assert.deepEqual(told(() => CjsGraph.commitValues(owner)), [
    [ "OnModified", "owner", "name" ],
    [ "OnModified", "owner", "weight" ],
    [ "OnModified", "owner", "child" ],
    [ "OnModified", "owner", "items" ]
  ]);
  assert.deepEqual(told(() => CjsGraph.commitValues(new Bare())), [], "a class without notify is told nothing");
});

test("the three routes agree for the object changed", () =>
{
  const run = route =>
  {
    const owner = watched("owner");
    owner.child = watched("child");
    return { told: told(() => route(owner)), weight: owner.child.weight };
  };

  const expected = { told: [ [ "OnModified", "child", "weight" ] ], weight: 5 };

  assert.deepEqual(run(owner => CjsGraph.set(owner, { child: { weight: 5 } }, { allowedOrigins: ClassInfo.typedOrigins })), expected);
  assert.deepEqual(run(owner => CjsGraph.set(owner.child, { weight: 5 }, { allowedOrigins: ClassInfo.typedOrigins })), expected);
  assert.deepEqual(run(owner =>
  {
    owner.child.weight = 5;
    CjsGraph.commitValues(owner.child, "weight");
  }), expected);
});

test("get filters by flags, and a hidden derived declaration leaves the visible base one", () =>
{
  class Base
  {
    value = 1;
    hidden = 2;
  }
  class Derived extends Base {}
  class Flags
  {
    shown = 1;
    transient = 2;
    readOnly = 3;
    secret = 4;
  }
  meta.decorateField(Base, "value", type.float32);
  meta.define({
    name: "GraphFlagBase",
    members: [
      [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
    ]
  })(Base);
  meta.decorateField(Derived, "hidden", type.float32);
  meta.define({
    name: "GraphFlagDerived",
    chainTo: Base,
    members: [
      [ meta.ATTR, "value", meta.READWRITE, "hidden" ]
    ]
  })(Derived);
  meta.decorateField(Flags, "shown", type.float32);
  meta.decorateField(Flags, "transient", type.float32);
  meta.decorateField(Flags, "readOnly", type.float32);
  // A runtime-only member claims its name and is never read.
  meta.decorateField(Flags, "secret", type.resource());
  meta.define({
    name: "GraphFlags",
    members: [
      [ meta.ATTR, "shown", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "transient", meta.READWRITE ],
      [ meta.ATTR, "readOnly", meta.READ ],
      [ meta.ATTR, "secret", meta.NONE ]
    ]
  })(Flags);

  assert.deepEqual(CjsGraph.get(new Derived(), { allowedOrigins: ClassInfo.typedOrigins, full: true, persistOnly: false }), { value: 2 });
  assert.deepEqual(CjsGraph.get(new Derived(), { allowedOrigins: ClassInfo.typedOrigins, full: true }), { value: 1 });
  assert.deepEqual(CjsGraph.get(new Derived(), { allowedOrigins: ClassInfo.typedOrigins, full: true, persistOnly: true }), { value: 1 });
  // BlueMemberIterator::SkipEquals compares the same row in both objects (BlueMemberIterator.cpp:121-148).
  assert.deepEqual(CjsGraph.get(new Derived(), { allowedOrigins: ClassInfo.typedOrigins, persistOnly: true }), {});
  const changedBase = new Derived();
  changedBase.value = 2;
  assert.deepEqual(CjsGraph.get(changedBase, { allowedOrigins: ClassInfo.typedOrigins, persistOnly: true }), { value: 2 });

  const flags = new Flags();
  // IRootWriter skips constructor defaults; BlueMemberIterator independently selects PERSIST rows.
  assert.deepEqual(CjsGraph.get(flags, { allowedOrigins: ClassInfo.typedOrigins }), {});
  assert.deepEqual(CjsGraph.get(flags, { allowedOrigins: ClassInfo.typedOrigins, full: true }), { shown: 1 });
  flags.transient = 9;
  assert.deepEqual(CjsGraph.get(flags, { allowedOrigins: ClassInfo.typedOrigins }), {});
  assert.deepEqual(CjsGraph.get(flags, { allowedOrigins: ClassInfo.typedOrigins, persistOnly: false }), { transient: 9 });
  const target = new Flags();
  CjsGraph.set(target, CjsGraph.getEmbeddedValues(flags, { allowedOrigins: ClassInfo.typedOrigins }), { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(target.transient, 9, "live input keeps non-persisted writable fields, as a plain bag does");
  class Holder { child = new Flags(); }
  meta.decorateField(Holder, "child", type.object.embed("GraphFlags"));
  meta.define({
    name: "GraphFlagHolder",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Holder);
  const holder = new Holder();
  CjsGraph.set(holder, { child: flags }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(holder.child.transient, 9);
  flags.transient = 2;
  assert.deepEqual(CjsGraph.get(flags, { allowedOrigins: ClassInfo.typedOrigins, full: true, persistOnly: false }), { shown: 1, transient: 2, readOnly: 3 });
  assert.deepEqual(CjsGraph.get(flags, { allowedOrigins: ClassInfo.typedOrigins, full: true, persistOnly: true }), { shown: 1 });
  assert.deepEqual(CjsGraph.get(flags, { allowedOrigins: ClassInfo.typedOrigins, full: true, persistOnly: false, roundTrip: true }), { shown: 1, transient: 2 });

  assert.equal(CjsGraph.set(flags, { readOnly: 9, secret: 9 }, { allowedOrigins: ClassInfo.typedOrigins }), false, "skipped, as DictReader skips what it may not write");
  assert.equal(flags.readOnly, 3);
  assert.throws(() => CjsGraph.set(flags, { nothing: 1 }, { allowedOrigins: ClassInfo.typedOrigins }), /Unknown graph member/);
});

/** A list with its own operations, recording what is asked of it. */
class MappedList extends Array
{
  calls = [];

  ReplaceItems(items)
  {
    this.calls.push(this.length);
    this.length = 0;
    for (const item of items) this.push(item);
  }

  // A live set empties and refills through IList (non-carbon-extensions.md, Live list edits through Values).
  Remove(index)
  {
    this.calls.push(this.length);
    if (index === -1) this.length = 0;
  }

  Append(item)
  {
    this.push(item);
    return true;
  }
}

class Listed
{
  name = "";
  mapped = new MappedList();
  plain = [];
  events = [];

  OnListModified(event, key, key2, value, target) { this.events.push([ event, key, value?.name ?? null, target.length ]); }
}

meta.decorateField(Listed, "name", type.string);
meta.decorateField(Listed, "mapped", type.list("GraphValueLeaf"));
meta.decorateField(Listed, "plain", type.list("GraphValueLeaf"));
meta.define({
  name: "GraphListed",
  interfaces: [ IListNotify ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mapped", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "plain", meta.READWRITE | meta.PERSIST ]
  ]
})(Listed);

const UNLOADSTART = 0x100000, INSERTED = 0x2;

test("a live set empties a mapped list through its own Remove with the old items in place, then refills it, once references resolve", () =>
{
  const object = new Listed(), mapped = object.mapped, old = leaf("old");
  mapped.push(old);

  CjsGraph.set(object, { mapped: [ { _ref: 3 } ], name: "x", plain: [ { _id: 3, name: "later" } ] }, { allowedOrigins: ClassInfo.typedOrigins });

  assert.deepEqual(mapped.calls, [ 1 ]);
  assert.equal(object.mapped, mapped);
  assert.equal(mapped[0].name, "later");
  assert.equal(mapped[0], object.plain[0]);
});

test("a mapped list is replaced on a fresh load too, and skipEvents writes it raw", () =>
{
  const built = CjsGraph.from(Listed, { mapped: [ { name: "a" } ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(built.mapped.calls, [ 0 ], "ReadList sends LOADFINISHED on a fresh load");
  assert.equal(built.mapped[0].name, "a");

  const raw = CjsGraph.from(Listed, { mapped: [ { name: "a" } ] }, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true });
  assert.deepEqual(raw.mapped.calls, []);
  assert.equal(raw.mapped.length, 1);
});

test("an ordinary array on a live list-notified owner sends the owner's events; a created owner fills raw", () =>
{
  const object = new Listed();
  object.plain.push(leaf("old"));

  CjsGraph.set(object, { plain: [ { name: "a" }, null, { name: "b" } ] }, { allowedOrigins: ClassInfo.typedOrigins });

  assert.equal(object.events.length, 3);
  assert.equal(object.events[0][3], 1, "UNLOADSTART sees the old items");
  assert.deepEqual(object.events.slice(1).map(([ , key, name ]) => [ key, name ]), [ [ 1, "a" ], [ 3, "b" ] ]);
  assert.equal(object.plain.length, 3);

  const built = CjsGraph.from(Listed, { plain: [ { name: "a" } ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(built.events, []);
  assert.equal(built.plain.length, 1);
  assert.equal(UNLOADSTART > INSERTED, true);
});

test("an unchanged list sends nothing, and an idMap record survives a staged list", () =>
{
  const object = new Listed(), item = leaf("a");
  object.plain.push(item);

  assert.equal(CjsGraph.set(object, { plain: [ item ] }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.deepEqual(object.events, []);

  const idMap = new Map();
  const changes = CjsGraph.set(object, { plain: [ leaf("b") ] }, { allowedOrigins: ClassInfo.typedOrigins, idMap });
  assert.equal(object.plain[0].name, "b");
  assert.equal(idMap.get(changes.plain[0]._ref), object.plain[0]);
});

test("-0 and 0 are the same value", () =>
{
  assert.equal(CjsGraph.valueIsEqual(-0, 0, float), true);
});

test("a fresh load of an empty mapped list still replaces it, because ReadList always sends LOADFINISHED", () =>
{
  const built = CjsGraph.from(Listed, { mapped: [] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(built.mapped.calls, [ 0 ]);

  const held = new Listed();
  CjsGraph.set(held, { mapped: [] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(held.mapped.calls, [], "a live set of an equal list is no change");
});

test("copy tells every changed PERSIST member, whether or not it is NOTIFY, as Copier does", () =>
{
  const source = watched("a"), target = watched("a");
  source.quiet = 5;

  assert.deepEqual(told(() => CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "OnModified", "a", "quiet" ] ]);
});

test("copy tells a new child only what differs from its defaults", () =>
{
  const source = watched("a"), target = watched("a");
  source.child = watched("kid");

  assert.deepEqual(told(() => CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins })), [ [ "OnModified", "kid", "name" ], [ "OnModified", "a", "child" ] ]);
});

test("copy sends what AssignTo does: LOADFINISHED for items on an ordinary list, and nothing for an empty one", () =>
{
  const LOADFINISHED = 6;
  const source = new Listed(), target = new Listed();
  source.plain.push(leaf("a"), leaf("b"));

  CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(target.events, [ [ LOADFINISHED, 0, null, 2 ] ]);

  const emptied = new Listed();
  CjsGraph.copy(new Listed(), emptied, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(emptied.events, []);
});

test("a load leaves a class's captured Map default empty", () =>
{
  class Weights { values = new Map(); }
  meta.decorateField(Weights, "values", type.map("float64"));
  meta.define({
    name: "GraphDefaultMap",
    members: [
      [ meta.ATTR, "values", meta.READWRITE | meta.PERSIST ]
    ]
  })(Weights);

  const first = CjsGraph.from(null, { _type: "GraphDefaultMap", values: { a: 1 } }, { allowedOrigins: ClassInfo.typedOrigins });

  assert.deepEqual(CjsGraph.get(first, { allowedOrigins: ClassInfo.typedOrigins }), { values: { a: 1 } });
  assert.deepEqual(CjsGraph.get(new Weights(), { allowedOrigins: ClassInfo.typedOrigins }), {});
});

test("a Map of typed values keeps each key's storage when it is written, in the value's key order", () =>
{
  class Colors { values = new Map(); }
  meta.decorateField(Colors, "values", type.map("vec4"));
  meta.define({
    name: "GraphTypedValuesMap",
    members: [
      [ meta.ATTR, "values", meta.READWRITE | meta.PERSIST ]
    ]
  })(Colors);

  const colors = CjsGraph.from(null, { _type: "GraphTypedValuesMap", values: { a: [ 1, 2, 3, 4 ], b: [ 5, 6, 7, 8 ] } }, { allowedOrigins: ClassInfo.typedOrigins });
  const a = colors.values.get("a");
  CjsGraph.set(colors, { values: { b: [ 0, 0, 0, 1 ], a: [ 9, 9, 9, 9 ], c: [ 1, 1, 1, 1 ] } }, { allowedOrigins: ClassInfo.typedOrigins });

  assert.equal(colors.values.get("a"), a, "no new typed array for a key the Map holds");
  assert.deepEqual(Array.from(a), [ 9, 9, 9, 9 ]);
  assert.deepEqual([ ...colors.values.keys() ], [ "b", "a", "c" ]);
});

test("writable references do not anchor inside a skipped read-only member", () =>
{
  class ReadOnlyAnchor { first = null; second = null; third = null; }
  meta.decorateField(ReadOnlyAnchor, "first", type.object.ref("GraphValueLeaf"));
  meta.decorateField(ReadOnlyAnchor, "second", type.object.ref("GraphValueLeaf"));
  meta.decorateField(ReadOnlyAnchor, "third", type.object.ref("GraphValueLeaf"));
  meta.define({
    name: "GraphReadOnlyAnchor",
    members: [
      [ meta.ATTR, "first", meta.READ ],
      [ meta.ATTR, "second", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "third", meta.READWRITE | meta.PERSIST ]
    ]
  })(ReadOnlyAnchor);
  const object = new ReadOnlyAnchor();
  object.first = object.second = object.third = leaf("shared");
  const options = { allowedOrigins: ClassInfo.typedOrigins, full: true, persistOnly: false };
  const values = CjsGraph.get(object, options);
  assert.equal(values.first.name, "shared");
  assert.equal(values.first._id, undefined);
  assert.equal(values.second.name, "shared");
  assert.deepEqual(values.third, { _ref: values.second._id });
  const restored = CjsGraph.from(ReadOnlyAnchor, values, { ...options, skipEvents: true });
  assert.equal(restored.first, null);
  assert.equal(restored.second.name, "shared");
  assert.equal(restored.third, restored.second);
});

test("values from another realm hydrate and edit without accepting foreign instances", () =>
{
  const options = { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true };
  const foreign = runInNewContext('({ name: "foreign" })');
  const object = CjsGraph.from(Leaf, foreign, options);
  assert.equal(object.name, "foreign");
  assert.deepEqual(CjsGraph.set(object, runInNewContext('({ name: "edited" })'), options), { name: "edited" });
  assert.throws(() => CjsGraph.from(Leaf, runInNewContext('new (class Value { name = "instance" })()'), options), /requires plain values/);
  assert.throws(() => CjsGraph.from(Leaf, { _ref: 1 }, options), /cannot construct a root from _ref/);
});

test("editing a list can replace a provisional identity from its equality probe", () =>
{
  const object = new Holder();
  object.items = [leaf("old")];
  const options = { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true };
  CjsGraph.set(object, { items: [{ _id: 1, name: "changed" }] }, options);
  assert.equal(object.items[0].name, "changed");
  assert.throws(() => CjsGraph.from(Holder, { items: [{ _id: 1, name: "a" }, { _id: 1, name: "b" }] }, options), /Duplicate _id: 1/);
});

test("equal deferred values settle through nested structure lists and embedded members", () =>
{
  class Nested { rows = []; }
  class Outer { rows = []; first = new Row(); second = new Row(); }
  meta.decorateField(Nested, "rows", type.object.embed.array("GraphValueRow"));
  meta.define({
    name: "GraphDeferredNestedRows",
    members: [
      [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ]
    ]
  })(Nested);
  meta.decorateField(Outer, "rows", type.object.embed.array("GraphDeferredNestedRows"));
  meta.decorateField(Outer, "first", type.rawStruct("GraphValueRow"));
  meta.decorateField(Outer, "second", type.rawStruct("GraphValueRow"));
  meta.define({
    name: "GraphDeferredOuterRows",
    members: [
      [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "first", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "second", meta.READWRITE | meta.PERSIST ]
    ]
  })(Outer);
  const options = { allowedOrigins: ClassInfo.typedOrigins };
  const values = { rows: [{ rows: [{ _ref: "row" }, { _id: "row", value: 4 }] }], first: { _ref: "scalar" }, second: { _id: "scalar", value: 8 } };
  const object = CjsGraph.from(Outer, values, options);
  assert.equal(CjsGraph.set(object, values, options), false);
  values.rows[0].rows[1].value = 5;
  values.second.value = 9;
  assert.notEqual(CjsGraph.set(object, values, options), false);
  assert.equal(object.rows[0].rows[0].value, 5);
  assert.equal(object.first.value, 9);
  assert.equal(CjsGraph.set(object, values, options), false);
});

for (const forward of [false, true]) test(`embedded vector ${forward ? "forward" : "backward"} references retain replayable changes and silent no-ops`, () =>
{
  class Vector { rows = []; calls = []; OnModified(name) { this.calls.push(name); } }
  meta.decorateField(Vector, "rows", type.object.embed.array("GraphValueRow"));
  meta.define({
    name: "GraphDeferredVector" + forward,
    interfaces: [ INotify ],
    members: [
      [ meta.ATTR, "rows", NOTIFIED ]
    ]
  })(Vector);
  const options = { allowedOrigins: ClassInfo.typedOrigins };
  const anchor = { _id: "row", value: 1 };
  const values = { rows: forward ? [{ _ref: "row" }, anchor] : [anchor, { _ref: "row" }] };
  const object = CjsGraph.from(Vector, values, options);
  object.calls.length = 0;
  const slots = object.rows.slice();
  assert.equal(CjsGraph.set(object, values, options), false);
  assert.deepEqual(object.calls, []);
  slots.forEach((slot, index) => assert.equal(object.rows[index], slot));
  anchor.value = 2;
  const changes = CjsGraph.set(object, values, options);
  assert.equal(changes.rows[0], object.rows[0]);
  assert.equal(changes.rows[0].value, 2);
  assert.deepEqual(object.calls, ["rows"]);
  object.calls.length = 0;
  assert.equal(CjsGraph.set(object, values, options), false);
  assert.deepEqual(object.calls, []);
  const replay = new Vector();
  CjsGraph.set(replay, changes, options);
  assert.deepEqual(replay.rows.map(row => row.value), [2, 2]);
  anchor.value = 3;
  const idMap = new Map();
  const references = CjsGraph.set(object, values, { ...options, idMap });
  assert.equal(idMap.get(references.rows[0]._ref), object.rows[0]);
  assert.equal(object.rows[0].value, 3);
  object.calls.length = 0;
  assert.equal(CjsGraph.set(object, values, { ...options, idMap: new Map() }), false);
  assert.deepEqual(object.calls, []);
  values.rows.push({ _ref: "row" });
  assert.notEqual(CjsGraph.set(object, values, options), false, "a new slot is a real change");
  assert.equal(CjsGraph.set(object, values, options), false);
  values.rows[2] = null;
  assert.notEqual(CjsGraph.set(object, values, options), false, "clearing a slot is a real change");
  assert.equal(CjsGraph.set(object, values, options), false);
  values.rows.pop();
  assert.notEqual(CjsGraph.set(object, values, options), false, "shrinking stays a real change");
  assert.equal(CjsGraph.set(object, values, options), false);});
