import assert from "node:assert/strict";
import test from "node:test";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";
import { BlueOS } from "../../npm/dist/blue/services/BlueOS.js";
import { CjsBlueTraversal } from "../../npm/dist/blue/services/CjsBlueTraversal.js";
import { CjsBlueTraversalPlan } from "../../npm/dist/blue/services/CjsBlueTraversalPlan.js";
import { CjsBlueTraversalWalk } from "../../npm/dist/blue/services/CjsBlueTraversalWalk.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { CjsGraphState, ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/index.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

/** A record that can hold a resource: its class has KeepAlive. */
class TravRecord
{
  value = 0;
  KeepAlive() { TravRecord.renewed.push(this); }
  static renewed = [];
}
meta.decorateField(TravRecord, "value", meta.struct.INT32_1(0));
meta.struct.define({ size: 4 })(TravRecord);
meta.define({ name: "CjsTravRecord" })(TravRecord);

/** A record that cannot: no KeepAlive and no object. */
class TravPlainRecord
{
  value = 0;
}
meta.decorateField(TravPlainRecord, "value", meta.struct.INT32_1(0));
meta.struct.define({ size: 4 })(TravPlainRecord);
meta.define({ name: "CjsTravPlainRecord" })(TravPlainRecord);

/** A resource. */
class TravResource
{
  static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
  KeepAlive() { TravResource.renewed.push(this); }
  static renewed = [];
}
meta.define({ name: "CjsTravResource" })(TravResource);

class TravNode extends ICjsGraphRoot
{
  child = null;
  embedded = null;
  items = [];
  weak = null;
  refWeak = null;
  records = [];
  plainRecords = [];
  resource = null;
  ours = null;
  constructor(name = "") { super(); this.name = name; }
}
meta.decorateField(TravNode, "child", type.object.ref("CjsTravNode"));
meta.decorateField(TravNode, "embedded", type.object.embed("CjsTravNode"));
meta.decorateField(TravNode, "items", type.list("CjsTravNode"));
meta.decorateField(TravNode, "weak", type.object.weak("CjsTravNode"));
meta.decorateField(TravNode, "refWeak", type.object.ref("CjsTravNode"));
meta.decorateField(TravNode, "records", type.structList("CjsTravRecord"));
meta.decorateField(TravNode, "plainRecords", type.structList("CjsTravPlainRecord"));
meta.decorateField(TravNode, "resource", type.object.ref("CjsTravResource"));
// Typed with no row: a CJS row.
meta.decorateField(TravNode, "ours", type.object.ref("CjsTravNode"));
meta.define(TravNode, {
  name: "CjsTravNode",
  notOwned: [ "refWeak" ],
  members: [
    [ be.ATTR, "child", 3 ],
    [ be.ATTR, "embedded", 3 ],
    [ be.ATTR, "items", 3 ],
    [ be.ATTR, "weak", 3 ],
    [ be.ATTR, "refWeak", 3 ],
    [ be.ATTR, "records", 3 ],
    [ be.ATTR, "plainRecords", 3 ],
    [ be.ATTR, "resource", 3 ]
  ]
});

/** An unexposed subclass: its instances answer with TravNode's record. */
class TravSubNode extends TravNode {}

/**
 * A tree of `count` nodes, each holding the next through a list and every seventh node again through `child`, with a
 * cycle back to the root.
 */
function Chain(count)
{
  const nodes = [];
  for (let i = 0; i < count; i++) nodes.push(new TravNode("n" + i));
  for (let i = 0; i + 1 < count; i++)
  {
    nodes[i].items.push(nodes[i + 1]);
    if (i % 7 === 0) nodes[i].child = nodes[Math.min(count - 1, i + 3)];
  }
  nodes[count - 1].child = nodes[0];
  return nodes;
}

test("ClassInfo: an index per record, a static on its class, and the object rows by mask", () =>
{
  const info = ClassInfo.exposeToBlue(TravNode);
  assert.ok(info.index >= 0);
  assert.equal(TravNode[ClassInfo.indexKey], info.index);
  assert.equal(TravSubNode[ClassInfo.indexKey], info.index, "an unexposed subclass answers with its nearest record");
  assert.notEqual(ClassInfo.exposeToBlue(TravRecord).index, info.index);

  assert.deepEqual(info.GetAllObjectMembers().map(row => row.key),
    [ "child", "embedded", "items", "weak", "refWeak", "records", "plainRecords", "resource" ]);
  assert.deepEqual(info.GetAllObjectMembers(ALL).map(row => row.key),
    [ "child", "embedded", "items", "weak", "refWeak", "records", "plainRecords", "resource", "ours" ]);
});

test("a resumable walk across many budget slices reaches every object exactly once", () =>
{
  const nodes = Chain(500);
  const reached = new Map();
  const plan = new CjsBlueTraversalPlan({
    mask: ALL,
    resumable: true,
    match: () => true,
    visit: object => { reached.set(object, (reached.get(object) ?? 0) + 1); }
  });

  // A fake clock: each read advances a millisecond, so a budget of 10 lets about ten objects through per slice.
  const monotonic = BlueOS.monotonic;
  let now = 0;
  BlueOS.monotonic = () => now++;
  try
  {
    const walk = new CjsBlueTraversalWalk();
    walk.Start(nodes[0], plan);
    let slices = 1;
    while (!walk.Run(10)) slices++;
    assert.ok(slices > 20, `took ${slices} slices`);
    assert.equal(walk.count, nodes.length);
    assert.equal(walk._seen.size, 0, "an ended walk holds nothing");
    assert.equal(walk._stack.length, 0);
  }
  finally
  {
    BlueOS.monotonic = monotonic;
  }
  assert.equal(reached.size, nodes.length);
  for (const count of reached.values()) assert.equal(count, 1);
});

test("a walk that is not resumable runs whole whatever its budget", () =>
{
  const nodes = Chain(200);
  const plan = new CjsBlueTraversalPlan({ mask: ALL, match: () => true, visit: () => {} });
  const monotonic = BlueOS.monotonic;
  let now = 0;
  BlueOS.monotonic = () => now++;
  try
  {
    const walk = new CjsBlueTraversalWalk();
    walk.Start(nodes[0], plan);
    assert.equal(walk.Run(1), true);
    assert.equal(walk.count, nodes.length);
  }
  finally
  {
    BlueOS.monotonic = monotonic;
  }
});

test("no walk follows weak or notOwned members; a resource held by ref is found and renewed", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  root.weak = new TravNode("weak");
  root.refWeak = new TravNode("refWeak");
  root.refWeak.resource = new TravResource();
  root.embedded = new TravSubNode("embedded");
  root.embedded.weak = root;
  root.resource = new TravResource();
  const names = [];
  assert.equal(traversal.Traverse(root, object => { names.push(object.name); }, { mask: ALL }), 3);
  assert.deepEqual(names.filter(Boolean).sort(), [ "embedded", "root" ]);

  assert.deepEqual(traversal.GetResources(root, []), [ root.resource ]);
  TravResource.renewed.length = 0;
  traversal.KeepGraphAlive(root);
  assert.deepEqual(TravResource.renewed, [ root.resource ]);

  const claimed = [];
  traversal.Walk(root, traversal.CreateClaimsPlan(object => { claimed.push(object.name); }));
  assert.deepEqual(claimed.sort(), [ "embedded", "root" ]);
});

test("every walk visits a resource and never enters it; claims and keep-alive stop differently, so they do not merge", () =>
{
  /** A resource that holds an object. */
  class TravHoldingResource extends ICjsGraphRoot
  {
    static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
    child = null;
  }
  meta.decorateField(TravHoldingResource, "child", type.object.ref("CjsTravNode"));
  meta.define(TravHoldingResource, { name: "CjsTravHoldingResource", members: [ [ be.ATTR, "child", 3 ] ] });
  class TravHolder2 extends ICjsGraphRoot
  {
    resource = null;
  }
  meta.decorateField(TravHolder2, "resource", type.object.ref("CjsTravHoldingResource"));
  meta.define(TravHolder2, { name: "CjsTravHolder2", members: [ [ be.ATTR, "resource", 3 ] ] });

  const traversal = new CjsBlueTraversal();
  const root = new TravHolder2();
  root.resource = new TravHoldingResource();
  root.resource.child = new TravNode("inResource");
  const reached = [];
  assert.equal(traversal.Traverse(root, object => { reached.push(object); }, { mask: ALL }), 2);
  assert.deepEqual(reached, [ root, root.resource ]);

  const claimed = [];
  const claims = traversal.CreateClaimsPlan(object => { claimed.push(object); });
  assert.throws(() => CjsBlueTraversalPlan.merge([ traversal.keepAlivePlan, claims ]), TypeError);
  // The claims plan never visits a resource, so its walk does not step onto one.
  assert.equal(traversal.Walk(root, claims), 1);
  assert.deepEqual(claimed, [ root ]);
});

test("Traverse reads every typed row by default, Carbon's alone on request, and false skips the children", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  root.ours = new TravNode("ours");
  root.child = new TravNode("child");
  root.child.child = new TravNode("grandchild");
  const visited = [];
  const visit = (object, parent, row, index) =>
  {
    visited.push([ object.name, (parent ?? {}).name ?? null, (row ?? {}).name ?? null, index ]);
    return object.name !== "child";
  };

  assert.equal(traversal.Traverse(root, visit, { mask: ClassInfo.RowMask.BLUE }), 2);
  assert.deepEqual(visited, [ [ "root", null, null, -1 ], [ "child", "root", "child", -1 ] ]);

  visited.length = 0;
  assert.equal(traversal.Traverse(root, visit), 3);
  assert.deepEqual(visited.map(entry => entry[0]).sort(), [ "child", "ours", "root" ]);
});

test("keep-alive reaches records that can hold a resource, once each, and leaves the others unread", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  root.child = new TravNode("child");
  root.items.push(root.child, new TravNode("item"));
  root.records.push(new TravRecord(), new TravRecord());
  root.child.resource = new TravResource();
  root.items[1].resource = root.child.resource;
  root.plainRecords.push(new TravPlainRecord());
  // A struct list of records that cannot hold a resource is not entered, even when it holds something else.
  root.plainRecords.push(new TravResource());

  TravRecord.renewed.length = 0;
  TravResource.renewed.length = 0;
  assert.equal(traversal.KeepGraphAlive(root), 6);
  assert.deepEqual(TravRecord.renewed, root.records.slice());
  assert.deepEqual(TravResource.renewed, [ root.child.resource ]);

  assert.equal(traversal.keepAlivePlan.resumable, true);
});

test("GetResources collects each resource once; the claims plan visits what carries graph state and runs whole", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  const a = new TravResource(), b = new TravResource();
  root.resource = a;
  root.child = new TravNode("child");
  root.child.resource = b;
  root.items.push(new TravNode("item"));
  root.items[0].resource = a;
  const out = [ "stale" ];
  assert.equal(traversal.GetResources(root, out), out);
  assert.deepEqual(new Set(out), new Set([ a, b ]));
  assert.equal(out.length, 2);

  // The claims plan visits only what carries graph state: the three nodes; it does not step onto the resources.
  const claimed = [];
  const claims = traversal.CreateClaimsPlan(object => { claimed.push(object); });
  assert.equal(claims.resumable, false);
  assert.equal(traversal.Walk(root, claims), 3);
  assert.deepEqual(new Set(claimed), new Set([ root, root.child, root.items[0] ]));
  assert.equal(claimed.length, 3);
});

test("a merged walk serves each plan, visits each object once, and is resumable only if all its plans are", () =>
{
  const traversal = new CjsBlueTraversal();
  const claimed = [];
  const claims = new CjsBlueTraversalPlan({ mask: ALL, stopStates: traversal.keepAlivePlan.stopStates,
    match: info => info.ctor === TravNode, visit: object => { claimed.push(object); } });
  const merged = CjsBlueTraversalPlan.merge([ traversal.keepAlivePlan, claims ]);
  assert.equal(merged.resumable, false);
  assert.equal(CjsBlueTraversalPlan.merge([ traversal.keepAlivePlan, traversal.keepAlivePlan ]).resumable, true);
  assert.equal(merged.mask, ALL);

  const root = new TravNode("root");
  root.records.push(new TravRecord());
  root.child = new TravNode("child");
  root.child.resource = new TravResource();
  TravRecord.renewed.length = 0;
  TravResource.renewed.length = 0;
  assert.equal(traversal.Walk(root, merged), 4);
  assert.deepEqual(TravRecord.renewed, [ root.records[0] ]);
  assert.deepEqual(TravResource.renewed, [ root.child.resource ]);
  assert.deepEqual(claimed, [ root, root.child ]);
});

test("a walk whose visit throws lets go of everything it holds", () =>
{
  const traversal = new CjsBlueTraversal();
  const nodes = Chain(20);
  assert.throws(() => traversal.Traverse(nodes[0], object => { if (object === nodes[10]) throw new Error("stop"); }, { mask: ALL }), /stop/);
  const walk = traversal._walks[0];
  assert.equal(walk._seen.size, 0);
  assert.equal(walk._stack.length, 0);
  assert.equal(traversal._depth, 0);
  // Nested whole walks use a walk each.
  let inner = 0;
  traversal.Traverse(nodes[0], object => { if (object === nodes[5]) inner = traversal.Traverse(nodes[15], () => {}, { mask: ALL }); }, { mask: ALL });
  assert.equal(inner, 20);
});

test("a new definition drops the compiled parts", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  traversal.Traverse(root, () => {}, { mask: ClassInfo.RowMask.BLUE });
  const plan = traversal._plans[ClassInfo.RowMask.BLUE];
  assert.ok(plan._parts[ClassInfo.exposeToBlue(TravNode).index]);
  class Later {}
  meta.define({ name: "CjsTravLater" })(Later);
  traversal.Traverse(root, () => {}, { mask: ClassInfo.RowMask.BLUE });
  assert.equal(plan._revision, ClassInfo._revision);
});

test("a class defined with skipRegistration drops the compiled parts too", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  traversal.Traverse(root, () => {}, { mask: ClassInfo.RowMask.BLUE });
  const plan = traversal._plans[ClassInfo.RowMask.BLUE];
  const records = plan._records;
  class Unregistered {}
  meta.define(Unregistered, { name: "CjsTravUnregistered", skipRegistration: true });
  assert.ok(ClassInfo._recordRevision > records, "a record made, registered or not, moves the record revision");
  traversal.Traverse(root, () => {}, { mask: ClassInfo.RowMask.BLUE });
  assert.equal(plan._records, ClassInfo._recordRevision, "the plan compiled again under it");
});

test("an INDESTRUCTIBLE object stops the claims walk; keep-alive, GetResources and Traverse pass through it", () =>
{
  const traversal = new CjsBlueTraversal(), desMan = new CjsBlueDesMan();
  const root = new TravNode("root"), shared = new TravNode("shared"), below = new TravNode("below");
  root.items.push(shared);
  shared.items.push(below);
  shared.resource = new TravResource();
  below.resource = new TravResource();
  desMan.SetIndestructible(shared);

  TravResource.renewed.length = 0;
  traversal.KeepGraphAlive(root);
  assert.deepEqual(TravResource.renewed, [ shared.resource, below.resource ]);
  assert.deepEqual(traversal.GetResources(root, []), [ shared.resource, below.resource ]);
  const visited = [];
  traversal.Traverse(root, object => { if (object.name) visited.push(object.name); });
  assert.deepEqual(visited, [ "root", "shared", "below" ]);
  const claimed = [];
  traversal.Walk(root, traversal.CreateClaimsPlan(object => { claimed.push(object.name); }));
  assert.deepEqual(claimed, [ "root" ]);
});

test("a resumable walk skips what ended between its slices", () =>
{
  const nodes = Chain(60);
  for (const node of nodes) node.resource = new TravResource();
  const traversal = new CjsBlueTraversal();
  const monotonic = BlueOS.monotonic;
  let now = 0;
  BlueOS.monotonic = () => now++;
  try
  {
    TravResource.renewed.length = 0;
    const walk = new CjsBlueTraversalWalk();
    walk.Start(nodes[0], traversal.keepAlivePlan);
    assert.equal(walk.Run(5), false);
    const before = TravResource.renewed.length;
    // Between frames the rest of the chain ends.
    for (const node of nodes) if (!TravResource.renewed.includes(node.resource)) (node.__cjs ??= new CjsGraphState()).state = CjsBlueDesMan.State.DESTRUCTED;
    while (!walk.Run(5));
    assert.equal(TravResource.renewed.length, before, "nothing beneath an ended object is renewed");
  }
  finally
  {
    BlueOS.monotonic = monotonic;
  }
});

test("a walk walks anything that can hold objects: a raw struct of a class with objects, and a property", () =>
{
  /** A struct class that holds an object. */
  class TravHolder
  {
    child = null;
  }
  meta.decorateField(TravHolder, "child", type.object.ref("CjsTravNode"));
  meta.define(TravHolder, { name: "CjsTravHolder", members: [ [ be.ATTR, "child", 3 ] ] });

  class TravRaw extends ICjsGraphRoot
  {
    raw = null;
    opaque = null;
    holder = null;
    plain = null;
    _held = null;
    get held() { return this._held; }
  }
  meta.decorateField(TravRaw, "raw", type.rawStruct("CcpParser::Program"));
  meta.decorateField(TravRaw, "opaque", type.object.embed());
  meta.decorateField(TravRaw, "holder", type.rawStruct("CjsTravHolder"));
  meta.decorateField(TravRaw, "plain", type.rawStruct("CjsTravPlainRecord"));
  meta.decorateField(TravRaw, "held", type.object.ref("CjsTravNode"));
  meta.define(TravRaw, {
    name: "CjsTravRaw",
    members: [
      [ be.ATTR, "raw", 3 ],
      [ be.ATTR, "opaque", 3 ],
      [ be.ATTR, "holder", 3 ],
      [ be.ATTR, "plain", 3 ],
      [ be.PROP_RO, "held" ]
    ]
  });

  // ClassInfo answers which members are or hold class instances: not a native raw struct, nor an untyped embed.
  assert.deepEqual(ClassInfo.findNearest(TravRaw).GetAllObjectMembers(ALL).map(row => row.key), [ "holder", "plain", "held" ]);

  const traversal = new CjsBlueTraversal();
  const root = new TravRaw();
  root.raw = { opcodes: [ 1, 2 ] };
  root.opaque = 7;
  root.holder = new TravHolder();
  root.holder.child = new TravNode("inHolder");
  root.plain = new TravPlainRecord();
  root._held = new TravNode("held");
  const reached = [];
  assert.equal(traversal.Traverse(root, object => { reached.push(object); }, { mask: ALL }), 5);
  assert.deepEqual(new Set(reached), new Set([ root, root.holder, root.holder.child, root._held, root.plain ]));
  // A struct with no child objects is not walked unless the plan visits its class.
  const nodes = new CjsBlueTraversalPlan({ mask: ALL, match: info => info.classId === "CjsTravNode", visit: () => {} });
  assert.equal(traversal.Walk(root, nodes), 4);
});

test("a plan's stop states are its own", () =>
{
  const root = new TravNode("root");
  root.child = new TravNode("child");
  root.child.child = new TravNode("grandchild");
  new CjsBlueDesMan().SetIndestructible(root.child);
  const traversal = new CjsBlueTraversal();
  assert.equal(traversal.Walk(root, new CjsBlueTraversalPlan({ mask: ALL, match: () => true, visit: () => {} })), 1);
  assert.equal(traversal.Walk(root, new CjsBlueTraversalPlan({ mask: ALL, match: () => true, visit: () => {}, stopStates: [] })), 3);
});

test("the claims walk neither visits nor enters a resource, and the desMan never takes one", () =>
{
  /** A resource with graph state that holds an object. */
  class TravGraphResource extends ICjsGraphRoot
  {
    static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
    child = null;
  }
  meta.decorateField(TravGraphResource, "child", type.object.ref("CjsTravNode"));
  meta.define(TravGraphResource, { name: "CjsTravGraphResource", members: [ [ be.ATTR, "child", 3 ] ] });
  class TravUser extends ICjsGraphRoot
  {
    resource = null;
  }
  meta.decorateField(TravUser, "resource", type.object.ref("CjsTravGraphResource"));
  meta.define(TravUser, { name: "CjsTravUser", members: [ [ be.ATTR, "resource", 3 ] ] });

  const traversal = new CjsBlueTraversal(), desMan = new CjsBlueDesMan();
  const root = new TravUser();
  root.resource = new TravGraphResource();
  root.resource.child = new TravNode("inResource");
  const claimed = [];
  traversal.Walk(root, traversal.CreateClaimsPlan(object => { claimed.push(object); }));
  assert.deepEqual(claimed, [ root ]);

  const resource = root.resource;
  desMan.DestructItem({parent: root, member: "resource", item: resource});
  assert.equal(root.resource, null);
  assert.equal(resource.IsDestructed(), false);
  assert.equal(resource.IsPendingDestruct(), false);
  assert.equal(desMan._pendingCount, 0);
});

test("the claims walk does not visit records, which carry no graph state", () =>
{
  const traversal = new CjsBlueTraversal(), desMan = new CjsBlueDesMan();
  const root = new TravNode("root");
  root.records.push(new TravRecord());
  root.plainRecords.push(new TravPlainRecord());
  root.child = new TravNode("child");
  // A released reference was queued elsewhere; this surviving owner must still claim it.
  desMan._QueueDelete(root.child, null);
  traversal.Walk(root, traversal.CreateClaimsPlan(object => desMan.Claim(object)));
  assert.equal(root.child.__cjs.state, CjsBlueDesMan.State.ACTIVE);
});

test("whether a structure list is entered does not depend on the order of the rows", () =>
{
  /** A record class with no KeepAlive whose list can reach one; its structure list of itself comes first. */
  class TravSelf
  {
    value = 0;
    selves = [];
    resources = [];
  }
  meta.decorateField(TravSelf, "value", meta.struct.INT32_1(0));
  meta.decorateField(TravSelf, "selves", type.structList("CjsTravSelf"));
  meta.decorateField(TravSelf, "resources", type.list("CjsTravResource"));
  meta.struct.define({ size: 4 })(TravSelf);
  meta.define(TravSelf, { name: "CjsTravSelf", members: [ [ be.ATTR, "selves", 3 ], [ be.ATTR, "resources", 3 ] ] });
  const traversal = new CjsBlueTraversal();
  const root = new TravSelf(), record = new TravSelf();
  root.selves.push(record);
  record.resources.push(new TravResource());
  TravResource.renewed.length = 0;
  traversal.KeepGraphAlive(root);
  assert.deepEqual(TravResource.renewed, record.resources);
});

test("a part whose compile throws is not kept", () =>
{
  let calls = 0;
  const plan = new CjsBlueTraversalPlan({
    mask: ALL,
    match: info => { if (info.classId === "CjsTravNode" && calls++ === 0) throw new Error("compile failed"); return true; },
    visit: () => {}
  });
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  root.child = new TravNode("child");
  root.child.child = new TravNode("deep");
  assert.throws(() => traversal.Walk(root, plan), /compile failed/);
  assert.equal(traversal.Walk(root, plan), 3);
});

test("merge refuses plans that read different rows, so no plan's visit sees what only another reaches", () =>
{
  const all = new CjsBlueTraversalPlan({ mask: ALL, match: () => true, visit: () => {} });
  const blue = new CjsBlueTraversalPlan({ mask: ClassInfo.RowMask.BLUE, match: () => true, visit: () => {} });
  assert.throws(() => CjsBlueTraversalPlan.merge([ all, blue ]), /different rows/);
  assert.equal(CjsBlueTraversalPlan.merge([ all, all ]).mask, ALL);
  const narrow = new CjsBlueTraversalPlan({ mask: ALL, edges: [ "embed" ], match: () => true, visit: () => {} });
  assert.throws(() => CjsBlueTraversalPlan.merge([ all, narrow ]), /different rows/);
  assert.deepEqual(CjsBlueTraversalPlan.merge([ narrow, narrow ]).edges, [ "embed" ]);
  const closed = new CjsBlueTraversalPlan({ mask: ALL, enter: () => false, match: () => true, visit: () => {} });
  assert.throws(() => CjsBlueTraversalPlan.merge([ all, closed ]), /different rows/);
  const open = new CjsBlueTraversalPlan({ mask: ALL, stopStates: [], match: () => true, visit: () => {} });
  assert.throws(() => CjsBlueTraversalPlan.merge([ all, open ]), /different rows/);
});

for (const refreshSharedPlan of [ false, true ])
{
  test(`a paused walk starts its pass again on changed definitions (shared plan refreshed: ${refreshSharedPlan})`, () =>
  {
    class RevisionNode extends ICjsGraphRoot { child = null; }
    const name = "CjsTravPausedRevision" + refreshSharedPlan;
    meta.decorateField(RevisionNode, "child", type.object.ref(name));
    meta.define(RevisionNode, { name, members: [ [ be.ATTR, "child", 3 ] ] });
    const root = new RevisionNode();
    root.child = new RevisionNode();
    const seen = [];
    const plan = new CjsBlueTraversalPlan({
      mask: ClassInfo.RowMask.BLUE, resumable: true, match: () => true, visit: object => { seen.push(object); }
    });
    const walk = new CjsBlueTraversalWalk(), monotonic = BlueOS.monotonic;
    let time = 0;
    BlueOS.monotonic = () => time++;
    try
    {
      walk.Start(root, plan);
      assert.equal(walk.Run(0), false);
      assert.deepEqual(seen, [ root ]);
      // Remove the BLUE row, so this plan no longer follows child.
      ClassInfo.setData(RevisionNode, { memberTable: [] });
      if (refreshSharedPlan)
      {
        const other = new CjsBlueTraversalWalk();
        other.Start(root, plan);
        assert.equal(other.Run(), true);
        assert.equal(other.count, 1);
      }
      seen.length = 0;
      assert.equal(walk.Run(), true);
      assert.deepEqual(seen, [ root ], "the pass starts again from its root, and no child is visited through obsolete rows");
      assert.equal(walk._stack.length, 0);
    }
    finally
    {
      BlueOS.monotonic = monotonic;
    }
  });
}

test("a definition changed before the first Run is adopted for every subsequent slice", () =>
{
  class FreshRevisionNode extends ICjsGraphRoot { child = null; }
  meta.decorateField(FreshRevisionNode, "child", type.object.ref("CjsTravFreshRevision"));
  const definition = { name: "CjsTravFreshRevision", members: [ [ be.ATTR, "child", 3 ] ] };
  meta.define(FreshRevisionNode, definition);
  const root = new FreshRevisionNode();
  root.child = new FreshRevisionNode();
  const seen = [];
  const plan = new CjsBlueTraversalPlan({
    mask: ALL, resumable: true, match: () => true, visit: object => { seen.push(object); }
  });
  const walk = new CjsBlueTraversalWalk(), monotonic = BlueOS.monotonic;
  let time = 0;
  BlueOS.monotonic = () => time++;
  try
  {
    walk.Start(root, plan);
    class LaterDefinition {}
    meta.define({ name: "CjsTravRegisteredBeforeFirstRun" })(LaterDefinition);
    assert.equal(walk.Run(0), false);
    assert.equal(walk.Run(), true);
    assert.deepEqual(seen, [ root, root.child ]);
  }
  finally
  {
    BlueOS.monotonic = monotonic;
  }
});

test("a walk meeting a value its member does not admit throws, naming the value, the member and the declared class", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  root.child = new TravResource();
  assert.throws(() => traversal.GetResources(root, []),
    { name: "TypeError", message: "CjsTravResource in CjsTravNode.child is not assignable to CjsTravNode" });
  root.child = "node";
  assert.throws(() => traversal.KeepGraphAlive(root),
    { name: "TypeError", message: "string in CjsTravNode.child is not assignable to CjsTravNode" });
  root.child = new TravNode("child");
  root.child.resource = new TravResource();
  assert.deepEqual(traversal.GetResources(root, []), [ root.child.resource ]);
});

/** A subtree with nothing to keep alive: no class in it has KeepAlive or leads to one. */
class PruneBare
{
  next = null;
}
meta.decorateField(PruneBare, "next", type.object.ref("CjsPruneBare"));
meta.define(PruneBare, { name: "CjsPruneBare", blue: true });

/** A base class without KeepAlive, and a subclass on its exposure chain with it. */
class PruneBase {}
meta.define(PruneBase, { name: "CjsPruneBase", blue: true });
class PruneDerived extends PruneBase
{
  KeepAlive() { PruneDerived.renewed.push(this); }
  static renewed = [];
}
meta.define(PruneDerived, { name: "CjsPruneDerived", chainTo: PruneBase });

/** An interface without KeepAlive, and a class that has it and the interface. */
class IPruneSource {}
meta.define(IPruneSource, { name: "ICjsPruneSource" });
class PruneSource
{
  KeepAlive() { PruneSource.renewed.push(this); }
  static renewed = [];
}
meta.define(PruneSource, { name: "CjsPruneSource", interfaces: [ IPruneSource ] });

/** Holds the bare subtree, a base-class row and an interface row. */
class PruneHolder
{
  bare = null;
  base = null;
  source = null;
}
meta.decorateField(PruneHolder, "bare", type.object.ref("CjsPruneBare"));
meta.decorateField(PruneHolder, "base", type.object.ref("CjsPruneBase"));
meta.decorateField(PruneHolder, "source", type.object.ref("ICjsPruneSource"));
meta.define(PruneHolder, { name: "CjsPruneHolder", blue: true });

test("keep-alive never enters a subtree that cannot lead to a class with KeepAlive, and reaches one under a base-class or an interface row", () =>
{
  const traversal = new CjsBlueTraversal();
  const holder = new PruneHolder();
  holder.bare = new PruneBare();
  holder.bare.next = new PruneBare();
  holder.base = new PruneDerived();
  holder.source = new PruneSource();

  PruneDerived.renewed.length = 0;
  PruneSource.renewed.length = 0;
  assert.equal(traversal.KeepGraphAlive(holder), 3, "the holder and the two it renews; the bare subtree is never entered");
  assert.deepEqual(PruneDerived.renewed, [ holder.base ], "a subclass under a base-class row is reached");
  assert.deepEqual(PruneSource.renewed, [ holder.source ], "an implementer under an interface row is reached");
  assert.deepEqual(traversal.keepAlivePlan.GetPart(ClassInfo.exposeToBlue(PruneHolder)).members.map(member => member.key), [ "base", "source" ]);

  // A plan that visits every class follows every row.
  assert.equal(traversal.Traverse(holder, () => {}), 5);
});
