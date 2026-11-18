import "../../src/blue/values.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { CjsSchema, type } from "../../src/blue/schema/index.js";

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
CjsSchema.define(ValuesInputChild, { name: "ValuesInputChild" });

class ValuesInputParent
{
  label = "";
  child = null;
}
CjsSchema.defineField(ValuesInputParent, "label", "type", { kind: "string" });
CjsSchema.decorateField(ValuesInputParent, "child", type.rootRef("ValuesInputChild"));
CjsSchema.defineField(ValuesInputParent, "label", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
CjsSchema.defineField(ValuesInputParent, "child", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
CjsSchema.define(ValuesInputParent, { name: "ValuesInputParent" });

const NOT_VALUES = [
  [ "a live instance", () => CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { label: "x" }) ],
  [ "an array", () => [ { label: "x" } ] ],
  [ "a string", () => "label" ]
];

test("a plain values object is accepted at every top-level entry point", () =>
{
  const model = CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { label: "a", child: { value: 2 } });
  assert.equal(model.label, "a");
  assert.equal(model.child.value, 2);

  assert.deepEqual([ ...CjsSchema.setValues(model, { label: "b" }) ], [ "label" ]);
  assert.deepEqual([ ...CjsSchema.setValues(model, { label: "c" }) ], [ "label" ]);
  assert.equal(CjsSchema.from("ValuesInputParent", { label: "d" }).label, "d");
});

test("a plain values object from another realm is still values", () =>
{
  // Graphene's panels build the bag in the editor window and hand it to the
  // runtime in its renderer iframe.
  const model = CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { label: "a" });
  const foreign = runInNewContext("({ label: \"from another realm\" })");

  assert.notEqual(Object.getPrototypeOf(foreign), Object.prototype);
  assert.deepEqual([ ...CjsSchema.setValues(model, foreign) ], [ "label" ]);
  assert.equal(model.label, "from another realm");
  assert.equal(CjsSchema.from("ValuesInputParent", runInNewContext("({ label: \"built\" })")).label, "built");
  // A null-prototype data dictionary (a Black/Red payload) is a plain values bag.
  assert.deepEqual([ ...CjsSchema.setValues(model, Object.assign(Object.create(null), { label: "no prototype" })) ], [ "label" ]);
  assert.equal(CjsSchema.from("ValuesInputParent", Object.assign(Object.create(null), { label: "bare" })).label, "bare");
  assert.throws(() => CjsSchema.setValues(model, runInNewContext("new (class Live { label = \"x\"; })()")),
    { name: "TypeError", message: /requires a plain values object/ });
});

for (const [ description, make ] of NOT_VALUES)
{
  test(`${description} is refused at the top level`, () =>
  {
    const target = CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { label: "target" });

    assert.throws(() => CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), make()), { name: "TypeError", message: /CjsSchema\.from requires a plain values object/ });
    assert.throws(() => CjsSchema.setValues(target, make()), { name: "TypeError", message: /CjsSchema\.setValues requires a plain values object/ });
    assert.throws(() => CjsSchema.setValues(target, make()), { name: "TypeError", message: /CjsSchema\.setValues requires a plain values object/ });
    assert.throws(() => CjsSchema.from("ValuesInputParent", make()), { name: "TypeError", message: /CjsSchema\.from requires a plain values object/ });
    assert.equal(target.label, "target", "a refused call changes nothing");
  });
}

test("from(X) on a live model is refused instead of half-aliasing its graph", () =>
{
  const X = CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { label: "x", child: { value: 7 } });
  assert.throws(() => CjsSchema.from(CjsSchema.getClassName(X.constructor), X), /received an instance of ValuesInputParent/);
});

test("null still means no values", () =>
{
  const model = CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { label: "kept" });

  assert.equal(CjsSchema.setValues(model, null), false);
  assert.equal(CjsSchema.setValues(model, null), false);
  assert.equal(model.label, "kept");

  assert.equal(CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), null).label, "", "a default instance");
  assert.equal(CjsSchema.from("ValuesInputParent", null).label, "");
});

test("CjsSchema.copy takes a live source or a plain one, and keeps the target", () =>
{
  const source = CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { label: "from-live" });
  const target = CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { label: "before" });

  assert.deepEqual([ ...CjsSchema.copy(target, source) ], [ "label" ]);
  assert.equal(target.label, "from-live");
  assert.notEqual(target, source, "a value copy into the existing target");

  CjsSchema.copy(target, { label: "from-plain" });
  assert.equal(target.label, "from-plain");
});

test("a child field still takes a live object as a reference", () =>
{
  const child = CjsSchema.from(CjsSchema.getClassName(ValuesInputChild), { value: 3 });
  const parent = CjsSchema.from(CjsSchema.getClassName(ValuesInputParent), { child });
  assert.equal(parent.child, child, "the rule is top-level only");
});
