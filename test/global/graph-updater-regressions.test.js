import assert from "node:assert/strict";
import test from "node:test";
import { GraphUpdater } from "../../npm/dist/blue/exposure/GraphUpdater.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { IList } from "../../npm/dist/blue/exposure/interfaces/IList.js";
import { ICopierCustomAssignment } from "../../npm/dist/blue/exposure/interfaces/ICopierCustomAssignment.js";
import { IListNotify } from "../../npm/dist/blue/exposure/interfaces/IListNotify.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";
import { type, meta, be } from "../../npm/dist/blue/exposure/index.js";
// Composes Blue: a list or member that takes an object claims it through the desMan.
import "../../npm/dist/blue/index.js";

class Node extends IRoot
{
  value = 0;
  children = new NodeList();
}
meta.decorateField(Node, "value", type.int32);
meta.decorateField(Node, "children", type.list("UpdaterRegressionNode"));
be.define({ name: "UpdaterRegressionNode", members: [
  [be.ATTR, "value", be.PERSIST],
  [be.ATTR, "children", be.PERSIST]
] })(Node);

class NodeList extends BlueList
{
  _itemType = Node;
  _className = "UpdaterRegressionNode";
}
meta.define(NodeList, { name: "UpdaterRegressionNodeList", interfaces: [IList, ICopierCustomAssignment] });

class Observer extends IListNotify
{
  events = [];
  OnListModified(event) { this.events.push(event); }
}

class RefusingNode extends Node
{
  Initialize() { return false; }
}
meta.define(RefusingNode, { name: "UpdaterRefusingNode", interfaces: [Node, IInitialize] });

class Row { value = 0; }
meta.decorateField(Row, "value", meta.struct.FLOAT32_1(0));
meta.struct.define({ size: 4 })(Row);
meta.define(Row, { name: "UpdaterCopyRow" });
class StructureOwner extends IRoot { rows = new BlueStructureList(Row); }
meta.decorateField(StructureOwner, "rows", type.structList("UpdaterCopyRow"));
be.define({ name: "UpdaterStructureOwner", members: [[be.ATTR, "rows", be.PERSIST]] })(StructureOwner);

test("an out-of-order edit resolves an alias before its nested definition", () =>
{
  const updater = new GraphUpdater(), root = new Node(), a = new Node(), b = new Node();
  a.value = 1;
  b.value = 2;
  a.children.Append(b);
  root.children.Append(a);
  root.children.Append(b);
  const values = updater.GetValues(root);
  assert.deepEqual(values.children[1], { _ref: 0, _guid: b.GetGuid() });
  values.children.reverse();
  values.children[1].children[0].value = 3;
  assert.ok(updater.Update(root, values));
  // The values name every held child, so they also give the list's order.
  assert.deepEqual(Array.from(root.children), [b, a]);
  assert.equal(b.value, 3);
  assert.equal(a.children[0], b);
  assert.equal(updater.Update(root, values), false);
});

test("forward aliases create one object and unresolved aliases do not silently release pointers", () =>
{
  const updater = new GraphUpdater();
  const values = { _type: "UpdaterRegressionNode", children: [
    { _ref: 1 }, { _type: "UpdaterRegressionNode", _id: 1, value: 7 }
  ] };
  const made = updater.FromValues(values);
  assert.equal(made.children.length, 2);
  assert.equal(made.children[0], made.children[1]);
  assert.equal(made.children[0].value, 7);
  assert.throws(() => updater.FromValues({ _ref: 1 }), /no definition/);
  assert.equal(updater.FromValues(values).children[0].value, 7, "a later call has its own definitions");
  const clone = updater.CloneTo(made);
  assert.equal(clone.children[0], clone.children[1]);
  assert.notEqual(clone.children[0], made.children[0]);
});

test("recursive custom list assignment keeps one copy of each source until the outer CopyTo completes", () =>
{
  const updater = new GraphUpdater(), source = new NodeList(), dest = new NodeList(), item = new Node();
  item.value = 9;
  source.Append(item);
  source.Append(item);
  assert.equal(updater.CopyTo(source, dest), dest);
  assert.equal(dest.length, 2);
  assert.equal(dest[0], dest[1]);
  assert.notEqual(dest[0], item);
  assert.equal(dest[0].value, 9);
  const first = dest[0];
  assert.equal(updater.CopyTo(source, dest), dest);
  assert.equal(dest[0], dest[1]);
  assert.notEqual(dest[0], first, "a completed outer call releases its memo");
});

test("copying an embedded list uses its assignment notifications rather than insertion events", () =>
{
  const source = new Node(), dest = new Node(), observer = new Observer();
  source.children.Append(new Node());
  source.children.Append(new Node());
  dest.children.Append(new Node());
  dest.children.SetNotify(observer);
  const storage = dest.children;
  assert.equal(new GraphUpdater().CopyTo(source, dest), dest);
  assert.equal(dest.children, storage);
  assert.deepEqual(observer.events, [BLUELISTEVENT.BELIST_UNLOADSTART, BLUELISTEVENT.BELIST_LOADFINISHED]);
  assert.equal(dest.children.length, 2);
  assert.notEqual(dest.children[0], source.children[0]);
});

test("a failed embedded list copy retains the assigned prefix without LOADFINISHED", () =>
{
  const source = new Node(), dest = new Node(), observer = new Observer();
  source.children.Append(new Node());
  assert.equal(source.children.Append(new RefusingNode()), true);
  dest.children.Append(new Node());
  const old = dest.children[0];
  dest.children.SetNotify(observer);
  assert.equal(new GraphUpdater().CopyTo(source, dest), null);
  assert.equal(dest.children.length, 1);
  assert.notEqual(dest.children[0], old);
  assert.notEqual(dest.children[0], source.children[0]);
  assert.deepEqual(observer.events, [BLUELISTEVENT.BELIST_UNLOADSTART]);
});

test("copying an embedded structure list assigns existing records without clear/append notifications", () =>
{
  const source = new StructureOwner(), dest = new StructureOwner(), row = new Row();
  row.value = 7;
  source.rows.Append(row);
  dest.rows.Append(new Row());
  const storage = dest.rows, held = dest.rows.GetAt(0), events = [];
  dest.rows.SetNotify({ OnStructureListModified: (...args) => events.push(args) });
  assert.equal(new GraphUpdater().CopyTo(source, dest), dest);
  assert.equal(dest.rows, storage);
  assert.equal(dest.rows.GetAt(0), held);
  assert.equal(held.value, 7);
  assert.deepEqual(events, []);
});

class Other extends IRoot {}
meta.define(Other, { name: "UpdaterInadmissibleItem" });

test("Update propagates typed-list insertion refusal after the accepted prefix", () =>
{
  const root = new Node(), held = new Node();
  root.children.Append(held);
  const result = new GraphUpdater().Update(root, { children: [
    { _type: "UpdaterRegressionNode", value: 3 }, { _type: "UpdaterInadmissibleItem" }
  ] });
  assert.equal(result, false);
  assert.equal(root.children.length, 2);
  assert.equal(root.children[0], held);
  assert.equal(held.value, 0);
  assert.equal(root.children[1].value, 3, "failure does not roll back successful writes");
});

class RefusingList extends NodeList
{
  Remove() { return false; }
}
meta.define(RefusingList, { name: "UpdaterRefusingList", interfaces: [IList, ICopierCustomAssignment] });

test("Update rejects an unknown guid without rebuilding a removal-refusing list", () =>
{
  const root = new Node(), held = new Node();
  root.children = new RefusingList();
  root.children.Append(held);
  assert.throws(() => new GraphUpdater().Update(root, { children: [{ _type: "UpdaterRegressionNode", _guid: -1 }] }),
    error => error instanceof TypeError && /children/.test(error.message));
  assert.deepEqual(Array.from(root.children), [held]);
});
