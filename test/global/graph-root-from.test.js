import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, IInitialize, ClassInfo } from "../../npm/dist/blue/index.js";
import { meta, be, type } from "../../npm/dist/blue/exposure/index.js";

class FromRoot extends IRoot
{
  value = 2;
  initialized = 0;

  Initialize()
  {
    this.initialized++;
  }
}
meta.decorateField(FromRoot, "value", type.float32);
be.define({
  name: "GraphFromRoot",
  inherit: [ IRoot ],
  interfaces: [ IInitialize ],
  members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ]
})(FromRoot);

class FromChild extends FromRoot {}
be.define({ name: "GraphFromChild", inherit: [ FromRoot ], chainTo: FromRoot })(FromChild);

test("inherited from uses the concrete class and initializes through the graph service", () =>
{
  const values = { value: 7 };
  const object = FromChild.from(values);
  assert.equal(object.constructor, FromChild);
  assert.equal(object.value, 7);
  assert.equal(object.initialized, 1);
  assert.deepEqual(values, { value: 7 });
  assert.equal(FromChild.from({}).value, 2);
  assert.equal(FromChild.from({}, { skipInitialize: true }).initialized, 0);
});

test("no values is from() or from({}): both build the class defaults, and null throws", () =>
{
  const none = FromChild.from();
  const empty = FromChild.from({});
  assert.equal(none.constructor, FromChild);
  assert.deepEqual(blue.classes.graph.GetValues(none, { skipGUIDs: true }), blue.classes.graph.GetValues(empty, { skipGUIDs: true }));
  assert.equal(none.value, 2);
  assert.equal(none.initialized, 1);
  assert.throws(() => FromChild.from(null), /ClassFrom: values must be a plain object/);
});

test("from forwards the JSON source to the shared values service", () =>
{
  const values = JSON.parse(JSON.stringify(blue.classes.graph.GetValues(
    Object.assign(new FromChild(), { value: Infinity }), { target: "json" }
  )));
  const object = FromChild.from(values, { source: "json" });
  assert.equal(object.constructor, FromChild);
  assert.equal(object.value, Infinity);
  assert.equal(object.initialized, 1);
});

test("from preserves service source and exact-class refusals", () =>
{
  for (const target of [ "red", "black", "unknown" ])
  {
    assert.throws(() => FromChild.from({}, { source: target }), /ClassFrom: no .* source/);
  }
  assert.throws(() => FromRoot.from({ _type: "GraphFromChild" }), /ClassFrom: values of GraphFromChild cannot make a GraphFromRoot/);
  assert.equal(FromChild.from({ _type: "GraphFromChild" }).constructor, FromChild);
});

test("from uses the registry's existing graph instance and passes options unchanged", () =>
{
  const graph = blue.classes.graph;
  const original = graph.ClassFrom;
  const values = { value: 3 };
  const options = { mask: ClassInfo.RowMask.BLUE, skipInitialize: true };
  const result = {};
  let calls = 0;
  graph.ClassFrom = function(clazz, input, passedOptions)
  {
    calls++;
    assert.equal(this, graph);
    assert.equal(clazz, FromChild);
    assert.equal(input, values);
    assert.equal(passedOptions, options);
    return result;
  };
  try
  {
    assert.equal(FromChild.from(values, options), result);
    assert.equal(calls, 1);
  }
  finally
  {
    graph.ClassFrom = original;
  }
});

/** A list item class, the one class its owner's list member declares. */
class FromListItem
{
  name = "";
}
meta.decorateField(FromListItem, "name", type.string);
meta.define({ name: "GraphFromListItem", members: [[ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ]] })(FromListItem);

class FromListOwner extends IRoot
{
  items = [];
}
meta.decorateField(FromListOwner, "items", type.list("GraphFromListItem"));
be.define({ name: "GraphFromListOwner", members: [[ be.ATTR, "items", be.READWRITE | be.PERSIST ]] })(FromListOwner);

test("from builds a list member's items of its declared class when they omit _type", () =>
{
  const owner = FromListOwner.from({ items: [{ name: "a" }, { name: "b" }] });
  assert.equal(owner.items.length, 2);
  assert.ok(owner.items.every(item => item.constructor === FromListItem));
  assert.deepEqual(owner.items.map(item => item.name), [ "a", "b" ]);
});
