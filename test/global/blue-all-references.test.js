// AllReferences (blue/src/AllReferences.cpp): the time-sliced index of everything reachable from one root.
import assert from "node:assert/strict";
import test from "node:test";
import { meta } from "../../src/blue/schema/index.js";
import { AllReferences, BlueOS } from "../../src/blue/index.js";
import { exposure as be } from "../../src/blue/exposure/be.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

class Marked {}
be.define({ name: "AllReferencesTestMarked" })(Marked);

class Node
{
  constructor(name) { this.name = name; }
}
meta.define(Node, {
  name: "AllReferencesTestNode",
  members: [
    { name: "child", key: "child", type: { kind: "rootRef", className: Node }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
    { name: "items", key: "items", type: { kind: "list", itemType: "AllReferencesTestNode" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
    { name: "byName", key: "byName", type: { kind: "map", valueType: Node }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
  ]
});
be.mapInterface(Marked)(Node);

/** A class whose exposure chains to Node's, so its chain is two classes long. */
class Leaf extends Node {}
meta.define(Leaf, { name: "AllReferencesTestLeaf" });
be.mapInterface()(Leaf);
be.exposureChainTo(Node)(Leaf);

const MARKED = "AllReferencesTestMarked";

/**
 * root.child = a, root.items = [ b, shared ], root.byName = { key: c }, a.child = shared, b.child = leaf.
 * `shared` has two holders: a's attribute and the root's list.
 */
function Graph()
{
  const root = new Node("root"), a = new Node("a"), b = new Node("b"), c = new Node("c");
  const shared = new Node("shared"), leaf = new Leaf("leaf");
  root.child = a;
  root.items = [ b, shared ];
  root.byName = new Map([[ "key", c ]]);
  a.child = shared;
  b.child = leaf;
  return { root, a, b, c, shared, leaf };
}

/** Runs Update until a pass is complete, returning the number of calls. */
function Pass(index, sec)
{
  let calls = 0;
  while (!index.Update(sec))
  {
    calls++;
    assert.ok(calls < 100000, "a pass completes");
  }
  return calls + 1;
}

/** Each reference with its parent replaced by a label. */
function Labelled(references, labels)
{
  return references.map(([ parent, type, key ]) => [ labels.get(parent) ?? "?", type, key ]);
}

/** Every object's references and the interface lists, by label. */
function State(index, nodes)
{
  const labels = new Map(Object.entries(nodes).map(([ label, object ]) => [ object, label ]));
  labels.set(nodes.root.items, "root.items");
  labels.set(nodes.root.byName, "root.byName");
  const state = {};
  for (const [ object, label ] of labels) state[label] = Labelled(index.GetReferences(object), labels);
  state.marked = index.FindInterface(nodes.root, MARKED).map(object => labels.get(object));
  return state;
}

test("the exposure holds Carbon's five methods in its order (AllReferences_Blue.cpp:13-50)", () =>
{
  const info = ClassInfo.exposeToBlue(AllReferences);
  assert.deepEqual(info.pyMethodTable.map(row => row.name).filter(name => [ "Update", "GetReferences", "FindInterface", "SetRoot", "GetRoot" ].includes(name)),
    [ "Update", "GetReferences", "FindInterface", "SetRoot", "GetRoot" ]);
  assert.deepEqual(info.interfaceTable, [ "IRoot", "AllReferences" ]);
});

test("one pass with a large budget equals many passes with a tiny one", () =>
{
  const nodes = Graph();
  const once = new AllReferences();
  once.SetRoot(nodes.root);
  assert.equal(Pass(once, 10), 1, "a large budget finishes in one call");

  // A clock that advances 1 ms per read: a 5 ms budget is a handful of objects per call (AllReferences.cpp:44-47).
  const monotonic = BlueOS.monotonic;
  let now = 0;
  BlueOS.monotonic = () => ++now;
  const sliced = new AllReferences();
  let calls;
  try
  {
    sliced.SetRoot(nodes.root);
    calls = Pass(sliced, 0.005);
  }
  finally
  {
    BlueOS.monotonic = monotonic;
  }
  assert.ok(calls > 1, `a tiny budget takes several calls (${calls})`);
  assert.deepEqual(State(sliced, nodes), State(once, nodes));
});

test("GetReferences lists every holder as [parent, type, name or index] (AllReferences.cpp:173-209)", () =>
{
  const nodes = Graph();
  const index = new AllReferences();
  index.SetRoot(nodes.root);
  Pass(index, 10);
  const state = State(index, nodes);

  assert.deepEqual(state.shared.sort(), [[ "a", 0, "child" ], [ "root.items", 1, 1 ]].sort());
  // A list is Carbon's object of its own: the item names the array, and the array names its owner's member.
  assert.deepEqual(state["root.items"], [[ "root", 0, "items" ]]);
  assert.deepEqual(state.b, [[ "root.items", 1, 0 ]]);
  // Carbon quirk: a dict item is type 1, as a list item is (AllReferences.cpp:188).
  assert.deepEqual(state.c, [[ "root.byName", 1, "key" ]]);
  assert.deepEqual(state.root, [], "the root is not referenced within its own tree");
  assert.deepEqual(index.GetReferences(new Node("stranger")), []);
});

test("a full pass drops a removed holder, and forgets an object with none left (AllReferences.cpp:133-171)", () =>
{
  const nodes = Graph();
  const index = new AllReferences();
  index.SetRoot(nodes.root);
  Pass(index, 10);

  nodes.a.child = null;
  Pass(index, 10);
  assert.deepEqual(index.GetReferences(nodes.shared), [[ nodes.root.items, 1, 1 ]]);

  const items = nodes.root.items;
  nodes.root.items = [ nodes.b ];
  Pass(index, 10);
  assert.deepEqual(index.GetReferences(nodes.shared), []);
  assert.equal(index._references.has(nodes.shared), false, "the last holder gone, the object is forgotten (Unlock's place)");
  assert.equal(index._references.has(items), false, "the old array is forgotten with it");
  assert.deepEqual(index.GetReferences(nodes.b), [[ nodes.root.items, 1, 0 ]]);
});

test("FindInterface answers from the root and from a subtree (AllReferences.cpp:211-239)", () =>
{
  const nodes = Graph();
  const index = new AllReferences();
  index.SetRoot(nodes.root);
  Pass(index, 10);

  const all = index.FindInterface(nodes.root, MARKED);
  assert.deepEqual(new Set(all), new Set([ nodes.root, nodes.a, nodes.b, nodes.c, nodes.shared ]));
  // In the recorded list's order, which is the walk's.
  assert.deepEqual(index.FindInterface(nodes.a, MARKED), all.filter(object => object === nodes.a || object === nodes.shared));
  assert.deepEqual(index.FindInterface(nodes.b, MARKED), [ nodes.b ]);
  assert.deepEqual(index.FindInterface(nodes.root, "AllReferencesTestUnknown"), []);

  // Carbon quirk (AllReferences.cpp:52-58): the object's own table is read once per class in its chain, so a Leaf
  // (chain Leaf, Node) is listed twice from the root, never under Node's Marked, and once from a subtree.
  assert.deepEqual(index.FindInterface(nodes.root, "AllReferencesTestLeaf"), [ nodes.leaf, nodes.leaf ]);
  assert.deepEqual(index.FindInterface(nodes.b, "AllReferencesTestLeaf"), [ nodes.leaf ]);
  assert.equal(all.includes(nodes.leaf), false);
});

test("HasRoute ends on a back reference outside the subtree (Fixes CE-243: Carbon recurses without end, AllReferences.cpp:268-303)", () =>
{
  const nodes = Graph();
  nodes.shared.child = nodes.a;
  const index = new AllReferences();
  index.SetRoot(nodes.root);
  Pass(index, 10);
  // The cycle a -> shared -> a does not pass through b, so it adds nothing below b.
  assert.deepEqual(index.FindInterface(nodes.b, MARKED), [ nodes.b ]);
  // From a, the cycle's objects are found once each.
  assert.deepEqual(new Set(index.FindInterface(nodes.a, MARKED)), new Set([ nodes.a, nodes.shared ]));
});

test("SetRoot(null) and Destruct clear everything (AllReferences.cpp:20-23, 241-261)", () =>
{
  const nodes = Graph();
  const index = new AllReferences();
  index.SetRoot(nodes.root);
  assert.equal(index.GetRoot(), nodes.root);
  Pass(index, 10);

  index.SetRoot(null);
  assert.equal(index.GetRoot(), null);
  assert.equal(index._references.size, 0);
  assert.equal(index._stack.length, 0);
  assert.equal(index._generation, 1);
  assert.deepEqual(index.GetReferences(nodes.shared), []);
  assert.deepEqual(index.FindInterface(nodes.root, MARKED), []);
  assert.equal(index.Update(10), true, "with no root, Update has nothing to do");

  index.SetRoot(nodes.root);
  Pass(index, 10);
  assert.equal(index.Destruct(), true);
  assert.equal(index.GetRoot(), null);
  assert.equal(index._references.size, 0);
});
