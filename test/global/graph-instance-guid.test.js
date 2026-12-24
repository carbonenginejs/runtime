import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../npm/dist/blue/index.js";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { meta, be, type } from "../../npm/dist/blue/exposure/index.js";

class GuidNode extends IRoot
{
  value = 0;
  child = null;
  items = [];
}
meta.decorateField(GuidNode, "value", type.int32);
meta.decorateField(GuidNode, "child", type.rootRef(GuidNode));
meta.decorateField(GuidNode, "items", type.list("InstanceGuidNode"));
be.define({
  name: "InstanceGuidNode",
  inherit: [ IRoot ],
  chainTo: IRoot,
  members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "child", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "items", be.READWRITE | be.PERSIST ]
  ]
})(GuidNode);

test("graph root constructors have no static getGuid alias", () =>
{
  for (const Constructor of [ ICjsGraphRoot, IRoot, GuidNode ])
  {
    assert.equal("getGuid" in Constructor, false);
    assert.equal(typeof Constructor.prototype.GetGuid, "function");
  }
});

test("instance GUID allocation remains lazy, stable and distinct", () =>
{
  const a = new GuidNode(), b = new GuidNode();
  assert.equal(a.__cjs, null);
  assert.equal(b.__cjs, null);
  const first = a.GetGuid();
  const state = a.__cjs;
  assert.ok(first > 0);
  assert.equal(a.GetGuid(), first);
  assert.equal(a.__cjs, state);
  assert.notEqual(b.GetGuid(), first);
});

test("list serialization preserves skipGUIDs and calls the instance door", t =>
{
  const root = new GuidNode(), child = new GuidNode(), item = new GuidNode();
  root.child = child;
  root.items.push(null, item);
  const skipped = blue.classes.graph.GetValues(root, { skipGUIDs: true });
  assert.equal(skipped.items[0], null);
  assert.equal(Object.hasOwn(skipped.items[1], "_guid"), false);
  assert.equal(item.__cjs, null);
  const getter = t.mock.method(item, "GetGuid");
  const values = blue.classes.graph.GetValues(root);
  assert.equal(getter.mock.callCount(), 1);
  assert.equal(values.items[1]._guid, item.__cjs.guid);
  assert.equal(values.items[0], null);
  assert.equal(root.__cjs, null);
  assert.equal(values.child._guid, child.__cjs.guid);
  assert.deepEqual(blue.classes.graph.GetValues(root), values);
});

test("pointer and list GUID matching retain held objects and no-op detection", () =>
{
  const root = new GuidNode(), child = new GuidNode(), a = new GuidNode(), b = new GuidNode();
  root.child = child;
  root.items.push(a, b);
  const values = blue.classes.graph.GetValues(root);
  values.child._guid = child.GetGuid();
  values.child.value = 3;
  values.items.reverse();
  values.items[0].value = 7;
  assert.equal(blue.classes.graph.SetValues(root, values), true);
  assert.equal(root.child, child);
  assert.equal(child.value, 3);
  // Items are edited in place by guid; values naming every item give the held list's order.
  assert.equal(root.items[0], b);
  assert.equal(root.items[1], a);
  assert.equal(b.value, 7);
  assert.equal(blue.classes.graph.SetValues(root, values), false);
});
