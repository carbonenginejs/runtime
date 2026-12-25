import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { blue, IRoot } from "../../npm/dist/blue/index.js";
import { meta, be, type } from "../../npm/dist/blue/exposure/index.js";

let constructed = 0;

class ValuesRoot extends IRoot
{
  value = 2;

  constructor()
  {
    super();
    constructed++;
  }
}
meta.decorateField(ValuesRoot, "value", type.int32);
be.define({
  name: "GraphValuesRoot",
  inherit: [ IRoot ],
  members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ]
})(ValuesRoot);

test("SetValues rejects a live values root before reading or changing members", () =>
{
  const target = new ValuesRoot(), values = new ValuesRoot();
  let reads = 0;
  Object.defineProperty(values, "value", {
    enumerable: true,
    get()
    {
      reads++;
      return 7;
    }
  });
  const count = constructed;

  assert.throws(() => blue.classes.graph.SetValues(target, values), {
    name: "TypeError", message: "SetValues: values must be a plain object"
  });
  assert.equal(reads, 0);
  assert.equal(target.value, 2);
  assert.equal(constructed, count);
});

test("ClassFrom rejects a live values root before reading members or constructing a target", () =>
{
  const values = new ValuesRoot();
  let reads = 0;
  Object.defineProperty(values, "value", {
    enumerable: true,
    get()
    {
      reads++;
      return 7;
    }
  });
  const count = constructed;

  assert.throws(() => blue.classes.graph.ClassFrom(ValuesRoot, values), {
    name: "TypeError", message: "ClassFrom: values must be a plain object"
  });
  assert.equal(reads, 0);
  assert.equal(constructed, count);
});

test("SetValues refuses non-record roots for both values and JSON sources", () =>
{
  const target = new ValuesRoot();
  for (const format of [ "values", "json" ])
  {
    for (const values of [ [], null, undefined, new Uint8Array(1), new Map(), new Set(), new Date(), 3, "value", true, () => {} ])
    {
      assert.throws(() => blue.classes.graph.SetValues(target, values, { source: format }), {
        name: "TypeError", message: "SetValues: values must be a plain object"
      });
      assert.equal(target.value, 2);
    }
  }
});

test("ClassFrom refuses non-record roots without constructing a target", () =>
{
  const count = constructed;
  for (const format of [ "values", "json" ])
  {
    for (const values of [ [], null, undefined, new Uint8Array(1), new Map(), new Set(), new Date(), 3, "value", true, () => {} ])
    {
      assert.throws(() => blue.classes.graph.ClassFrom(ValuesRoot, values, { source: format }), {
        name: "TypeError", message: "ClassFrom: values must be a plain object"
      });
      assert.equal(constructed, count);
    }
  }
});

test("SetValues accepts ordinary, null-prototype and other-realm records", () =>
{
  for (const values of [ { value: 7 }, Object.assign(Object.create(null), { value: 7 }), runInNewContext("({ value: 7 })") ])
  {
    for (const format of [ "values", "json" ])
    {
      const target = new ValuesRoot();
      assert.ok(blue.classes.graph.SetValues(target, values, { source: format }));
      assert.equal(target.value, 7);
      assert.equal(Object.hasOwn(values, "_type"), false);
      assert.equal(values.value, 7);
    }
  }
});

test("ClassFrom accepts ordinary, null-prototype and other-realm records", () =>
{
  for (const values of [ { value: 7 }, Object.assign(Object.create(null), { value: 7 }), runInNewContext("({ value: 7 })") ])
  {
    for (const format of [ "values", "json" ])
    {
      const object = blue.classes.graph.ClassFrom(ValuesRoot, values, { source: format });
      assert.equal(object.constructor, ValuesRoot);
      assert.equal(object.value, 7);
      assert.equal(Object.hasOwn(values, "_type"), false);
      assert.equal(values.value, 7);
    }
  }
});
