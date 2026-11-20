import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { meta } from "../../src/blue/schema/index.js";
import { blue } from "../../src/blue/index.js";

class Node
{
  constructor(name) { this.name = name; }
}
meta.define(Node, {
  name: "BlueFindNode",
  members: [
    { name: "child", key: "child", type: { kind: "rootRef", className: Node }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
    { name: "items", key: "items", type: { kind: "list", itemType: "BlueFindNode" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
    { name: "byName", key: "byName", type: { kind: "map", valueType: Node }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
  ]
});

function graph()
{
  const root = new Node("root"), a = new Node("a"), b = new Node("b"), c = new Node("c");
  root.child = a;
  root.items = [ b ];
  root.byName = new Map([[ "key", c ]]);
  a.child = c;
  return { root, a, b, c };
}

test("FindRoute returns every route as [parent, type, key] steps (Find.cpp:436-463)", () =>
{
  const { root, a, c } = graph();
  const routes = blue.FindRoute(root, c);
  // Carbon marks each object seen, so c is reached once per distinct parent path
  // the stack walk opens before c is visited.
  assert.ok(routes.length >= 1);
  for (const route of routes)
  {
    let at = root;
    for (const [ parent, type, key ] of route)
    {
      assert.ok(type === 0 || type === 1);
      if (type === 0) { assert.equal(parent, at); at = parent[key]; }
      else at = parent instanceof Map ? parent.get(key) : parent[key];
    }
    assert.equal(at, c, "every route replays to the destination");
  }
  assert.deepEqual(routes.find(route => route[0][2] === "child"), [[ root, 0, "child" ], [ a, 0, "child" ]]);
  assert.deepEqual(routes.find(route => route[0][2] === "byName"), [[ root, 0, "byName" ], [ root.byName, 1, "key" ]]);
  assert.deepEqual(blue.FindRoute(root, root), [[]]);
  assert.throws(() => blue.FindRoute(null, c), /neither from nor to/);
});

test("a collection step is Carbon's two steps: the member, then the index", () =>
{
  const { root, b } = graph();
  assert.deepEqual(blue.FindFirstRoute(root, b), [[ root, 0, "items" ], [ root.items, 1, 0 ]]);
});

test("FindFirstRoute returns one route, [] for itself, and throws without one (Find.cpp:466-504)", () =>
{
  const { root, a, c } = graph();
  const route = blue.FindFirstRoute(root, c);
  assert.ok(route.length >= 1);
  assert.deepEqual(blue.FindFirstRoute(root, root), []);
  assert.throws(() => blue.FindFirstRoute(a, root), /No valid route found/);
  assert.throws(() => blue.FindFirstRoute(null, root), TypeError);
});

test("FindAllReferences maps each reached object to the references reaching it (Find.cpp:551-599)", () =>
{
  const { root, a, b, c } = graph();
  const references = blue.FindAllReferences(root);
  assert.deepEqual(references.get(a), [[ root, 0, "child" ]]);
  assert.deepEqual(references.get(b), [[ root.items, 1, 0 ]]);
  assert.deepEqual(references.get(c).map(([ parent, type, key ]) => [ parent === a || parent === root.byName, type, key ]).sort(),
    [[ true, 0, "child" ], [ true, 1, "key" ]].sort());
  assert.equal(references.has(root), false, "the root is not referenced within its own tree");
  // Carbon dereferences root unchecked (Find.cpp:556).
  assert.throws(() => blue.FindAllReferences(null), TypeError);
});

test("FindReference answers reachability (Find.cpp:507-548)", () =>
{
  const { root, a, c } = graph();
  assert.equal(blue.FindReference(root, c), true);
  assert.equal(blue.FindReference(a, root), false);
  assert.equal(blue.FindReference(root, root), true);
  assert.equal(blue.FindReference(null, root), false);
});

test("FindInterface tests only the object's own interface table, as Carbon's IsMatch does (Find.cpp:159-173)", () =>
{
  class IMarker {}
  meta.define(IMarker, { name: "BlueFindIMarker" });
  class Marked extends Node {}
  meta.define(Marked, { name: "BlueFindMarked" });
  CjsSchema.be.interface(IMarker)(Marked);
  class Chained extends Node {}
  meta.define(Chained, { name: "BlueFindChained" });
  CjsSchema.be.chainTo(Marked)(Chained);

  const root = new Node("root");
  const marked = new Marked("marked");
  const chained = new Chained("chained");
  root.items = [ marked, chained ];

  // Through QueryInterface the chained class does expose IMarker...
  assert.equal(blue.classes.QueryThisInterface(chained, IMarker, chained.constructor, 1), chained);
  // ...but Carbon's Find tests the concrete class's own table only.
  assert.deepEqual(blue.FindInterface(root, "BlueFindIMarker"), [ marked ]);
  assert.deepEqual(new Set(blue.FindInterface(root, "IRoot")), new Set([marked, chained]),
    "EXPOSURE_BEGIN_IMP adds IRoot only to classes with an exposure table");
  assert.deepEqual(blue.FindInterface(root, "NoSuchInterface"), []);
  assert.deepEqual(blue.FindInterface(null, "BlueFindIMarker"), []);
});

test("Find follows only rows with Carbon's own PERSIST bit, not a READ row our values path persists (Find.cpp:243)", () =>
{
  class Owner { persisted = null; readOnly = null; }
  meta.define(Owner, {
    name: "BlueFindPersistOwner",
    members: [
      { name: "persisted", key: "persisted", type: { kind: "rootRef", className: Node }, exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { persist: true, read: true, write: true } },
      { name: "readOnly", key: "readOnly", type: { kind: "rootRef", className: Node }, exposure: { macro: "MAP_ATTRIBUTE", flags: 1 }, edit: { persist: true, read: true } }
    ]
  });
  const owner = Object.assign(new Owner(), { persisted: new Node("persisted"), readOnly: new Node("read") });
  assert.deepEqual(blue.classes.Find(owner, "x.BlueFindNode").map(value => value.name), [ "persisted" ]);
});
