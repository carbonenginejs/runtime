import assert from "node:assert/strict";
import test from "node:test";
import { CjsGraph, ClassInfo } from "../../src/global/graph/index.js";

class Leaf { value = -1; }
class List extends Array
{
  calls = [];
  ReplaceItems(items)
  {
    this.calls.push(Array.from(this, item => item.value));
    this.length = 0;
    this.push(...items);
  }

  // A live set empties and refills through IList (non-carbon-extensions.md, Live list edits through Values).
  Remove(index)
  {
    this.calls.push(Array.from(this, item => item.value));
    if (index === -1) this.length = 0;
  }

  Append(item)
  {
    this.push(item);
    return true;
  }
}
class Bag { items = new List(new Leaf()); }
class Root { copy = new Bag(); middle = new Bag(); source = null; leaf = null; }
CjsGraph.define(Leaf, { name: "StagedEmbeddedLeaf", members: [{ name: "value", type: "int32" }] });
CjsGraph.define(Bag, { name: "StagedEmbeddedBag", members: [
  { name: "items", type: "list", edge: { kind: "ref", collection: true, type: Leaf } }
] });
CjsGraph.define(Root, { name: "StagedEmbeddedRoot", members: [
  { name: "copy", type: "rawStruct", edge: { kind: "embed", type: Bag } },
  { name: "middle", type: "rawStruct", edge: { kind: "embed", type: Bag } },
  { name: "source", type: "rootRef", edge: { kind: "ref", type: Bag } },
  { name: "leaf", type: "rootRef", edge: { kind: "ref", type: Leaf } }
] });
const options = { allowedOrigins: ClassInfo.typedOrigins };

for (const create of [false, true]) for (const reverse of [false, true])
{
  test(`${create ? "from" : "set"} copies staged lists through embedded reference chains (${reverse ? "backward" : "forward"})`, () =>
  {
    const entries = [
      ["copy", { _ref: "middle" }],
      ["middle", { _id: "middle", _ref: "source" }],
      ["source", { _id: "source", items: [{ _ref: "leaf" }] }],
      ["leaf", { _id: "leaf", value: 7 }]
    ];
    const values = Object.fromEntries(reverse ? entries.reverse() : entries);
    const target = new Root(), held = target.copy;
    const root = create ? CjsGraph.from(Root, values, options) : (CjsGraph.set(target, values, options), target);
    if (!create) assert.equal(root.copy, held);
    for (const bag of [root.copy, root.middle, root.source])
    {
      assert.deepEqual(Array.from(bag.items, item => item.value), [7]);
      assert.deepEqual(bag.items.calls, [[-1]], "one publication still observes the old list");
    }
    assert.notEqual(root.copy, root.source);
    assert.equal(root.source.items[0], root.leaf);
    assert.deepEqual(CjsGraph.get(root.copy, { ...options, full: true }), { items: [{ value: 7 }] });
  });
}

test("unresolved staged-list aliases emit no replacement callbacks", () =>
{
  const root = new Root();
  assert.throws(() => CjsGraph.set(root, {
    copy: { _ref: "source" }, source: { _id: "source", items: [{ _ref: "missing" }] }
  }, options), /Unresolved _ref/);
  assert.deepEqual(root.copy.items.calls, []);
  assert.deepEqual(root.source.items.calls, []);
});
