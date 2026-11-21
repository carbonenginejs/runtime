import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { CjsSchema, type, meta } from "../../src/blue/schema/index.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";

// The top-level values rule: from/set exist for
// hydration and dehydration, so what arrives at the top is a plain values
// object. A live object there used to be read as a bag, building a new object
// that aliased the original's children. null still means "no values".

class ValuesInputChild
{
  value = 0;
}
CjsSchema.defineField(ValuesInputChild, "value", "type", { kind: "float32" });
CjsSchema.defineField(ValuesInputChild, "value", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
meta.define(ValuesInputChild, { name: "ValuesInputChild" });

class ValuesInputParent
{
  label = "";
  child = null;
}
CjsSchema.defineField(ValuesInputParent, "label", "type", { kind: "string" });
meta.decorateField(ValuesInputParent, "child", type.rootRef("ValuesInputChild"));
CjsSchema.defineField(ValuesInputParent, "label", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
CjsSchema.defineField(ValuesInputParent, "child", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
meta.define(ValuesInputParent, { name: "ValuesInputParent" });

const NOT_VALUES = [
  [ "a live instance", () => CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "x" }) ],
  [ "an array", () => [ { label: "x" } ] ],
  [ "a string", () => "label" ]
];

test("a plain values object is accepted at every top-level entry point", () =>
{
  const model = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "a", child: { value: 2 } });
  assert.equal(model.label, "a");
  assert.equal(model.child.value, 2);

  assert.deepEqual(Object.keys(CjsGraph.set(model, { label: "b" })), [ "label" ]);
  assert.deepEqual(Object.keys(CjsGraph.set(model, { label: "c" })), [ "label" ]);
  assert.equal(CjsGraph.from("ValuesInputParent", { label: "d" }).label, "d");
});

test("a plain values object from another realm is still values", () =>
{
  // Graphene's panels build the bag in the editor window and hand it to the
  // runtime in its renderer iframe.
  const model = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "a" });
  const foreign = runInNewContext("({ label: \"from another realm\" })");

  assert.notEqual(Object.getPrototypeOf(foreign), Object.prototype);
  assert.deepEqual(Object.keys(CjsGraph.set(model, foreign)), [ "label" ]);
  assert.equal(model.label, "from another realm");
  assert.equal(CjsGraph.from("ValuesInputParent", runInNewContext("({ label: \"built\" })")).label, "built");
  // A null-prototype data dictionary (a Black/Red payload) is a plain values bag.
  assert.deepEqual(Object.keys(CjsGraph.set(model, Object.assign(Object.create(null), { label: "no prototype" }))), [ "label" ]);
  assert.equal(CjsGraph.from("ValuesInputParent", Object.assign(Object.create(null), { label: "bare" })).label, "bare");
  assert.throws(() => CjsGraph.set(model, runInNewContext("new (class Live { label = \"x\"; })()")),
    { name: "TypeError", message: /requires plain values/ });
});

for (const [ description, make ] of NOT_VALUES)
{
  test(`${description} is refused at the top level`, () =>
  {
    const target = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "target" });

    assert.throws(() => CjsGraph.from(getRegisteredClassName(ValuesInputParent), make()), { name: "TypeError", message: /Graph from requires plain values/ });
    assert.throws(() => CjsGraph.set(target, make()), { name: "TypeError", message: /Graph set requires plain values/ });
    assert.throws(() => CjsGraph.set(target, make()), { name: "TypeError", message: /Graph set requires plain values/ });
    assert.throws(() => CjsGraph.from("ValuesInputParent", make()), { name: "TypeError", message: /Graph from requires plain values/ });
    assert.equal(target.label, "target", "a refused call changes nothing");
  });
}

test("from(X) on a live model is refused instead of half-aliasing its graph", () =>
{
  const X = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "x", child: { value: 7 } });
  assert.throws(() => CjsGraph.from(getRegisteredClassName(X.constructor), X), /Graph from requires plain values/);
});

test("null still means no values", () =>
{
  const model = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "kept" });

  assert.equal(CjsGraph.set(model, null), false);
  assert.equal(model.label, "kept");

  assert.equal(CjsGraph.from(getRegisteredClassName(ValuesInputParent), null).label, "", "a default instance");
  assert.equal(CjsGraph.from("ValuesInputParent", null).label, "");
});

test("set takes a live source's values or plain ones, and keeps the target", () =>
{
  const source = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "from-live" });
  const target = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "before" });

  assert.deepEqual(Object.keys(CjsGraph.set(target, CjsGraph.get(source, { full: true, persistOnly: false }))), [ "label" ]);
  assert.equal(target.label, "from-live");
  assert.notEqual(target, source, "a value copy into the existing target");

  CjsGraph.set(target, { label: "from-plain" });
  assert.equal(target.label, "from-plain");
});

test("a child field still takes a live object as a reference", () =>
{
  const child = CjsGraph.from(getRegisteredClassName(ValuesInputChild), { value: 3 });
  const parent = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { child });
  assert.equal(parent.child, child, "the rule is top-level only");
});
