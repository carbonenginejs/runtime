import assert from "node:assert/strict";
import test from "node:test";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";

import { blue } from "../../npm/dist/blue/index.js";
import { BlueAsyncRes } from "../../npm/dist/blue/resman/BlueAsyncRes.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

class Graph
{
    // Every declared member has its default: GetResources walks the declared graph and reads each one.
    child = null;
    list = null;
    embedded = null;
    weak = null;
    raw = null;
    unknown = null;
    untyped = null;
    numbers = null;

    constructor(name) { this.name = name; }
}
meta.decorateField(Graph, "child", type.rootRef(Graph));
meta.decorateField(Graph, "list", type.list("BlueTraversalGraph"));
meta.decorateField(Graph, "embedded", type.object.embed(Graph));
meta.decorateField(Graph, "weak", type.object.weak(Graph));
meta.decorateField(Graph, "raw", type.rawStruct(Graph));
meta.decorateField(Graph, "unknown", type.unknown);
meta.decorateField(Graph, "untyped", type.object.embed());
meta.decorateField(Graph, "numbers", type.list("uint32"));
meta.define(Graph, {
    name: "BlueTraversalGraph",
    members: [
        [ be.ATTR, "child", 3 ],
        [ be.ATTR, "list", 3 ],
        [ be.ATTR, "embedded", 3 ],
        [ be.ATTR, "weak", 3 ],
        [ be.ATTR, "raw", 3 ],
        [ be.ATTR, "unknown", 3 ],
        [ be.ATTR, "untyped", 3 ],
        [ be.ATTR, "numbers", 3 ]
    ]
});

// Preorder over blue.EnumerateChildren in canonical order, once per object,
// so each test checks which edges EnumerateChildren reports and their order.
function names(root)
{
    const visited = [], seen = new Set();
    const visit = value =>
    {
        if (seen.has(value)) return;
        seen.add(value);
        visited.push(value.name);
        const children = [];
        blue.EnumerateChildren(value, child => children.push(child));
        for (const child of children) visit(child);
    };
    visit(root);
    return visited;
}

test("plain declarations select references and typed embedded objects, never opaque data", () =>
{
    const root = new Graph("root");
    root.child = new Graph("child");
    root.embedded = new Graph("embedded");
    for (const key of ["weak", "raw", "unknown", "untyped", "undeclared"])
    {
        root[key] = new Graph(key);
    }
    root.numbers = [new Graph("wrong scalar value")];
    assert.deepEqual(names(root), ["root", "child", "embedded"]);
});

test("immediate enumeration reports repeated edges; recursive visitation handles shared cycles", () =>
{
    const root = new Graph("root");
    const child = new Graph("child");
    root.child = child;
    root.list = [child, null, root];
    child.child = root;
    const edges = [];
    blue.EnumerateChildren(root, (value, field, index) => edges.push([value.name, field.name, index]));
    assert.deepEqual(edges, [["child", "child", null], ["child", "list", 0], ["root", "list", 2]]);
    assert.deepEqual(names(root), ["root", "child"]);
});

test("the filtered overload reports attributes and list items separately, and skips filtered members (Find.h:66-137)", () =>
{
    const root = new Graph("root");
    root.child = new Graph("a");
    root.list = [new Graph("c"), new Graph("d")];
    const enumerate = filter =>
    {
        const calls = [];
        blue.EnumerateChildren__Filter(root,
            (child, type, member, offset) => calls.push(["attribute", child.name, type, member.name, offset]),
            (child, index, member, list) => calls.push(["list", child.name, index, member.name, list === root.list]),
            (child, key, member, map) => calls.push(["dict", child.name, key, member.name, map]),
            filter);
        return calls;
    };
    assert.deepEqual(enumerate(() => true), [
        ["attribute", "a", Graph, "child", 0],
        ["list", "c", 0, "list", true],
        ["list", "d", 1, "list", true]
    ]);
    assert.deepEqual(enumerate(member => member.name !== "list"), [
        ["attribute", "a", Graph, "child", 0]
    ]);
});

test("native default is derived declarations before inherited storage, even under a live property", () =>
{
    class Base {}
    meta.decorateField(Base, "_baseChild", type.rootRef(Graph));
    meta.define(Base, { name: "BlueTraversalBase", members: [
        [ be.ATTR, "child", 3, "_baseChild" ]
    ] });
    class Derived extends Base
    {
        get child() { throw new Error("live getter was invoked"); }
    }
    meta.decorateField(Derived, "_ownChild", type.rootRef(Graph));
    meta.decorateField(Derived, "child", type.rootRef(Graph));
    meta.define(Derived, { name: "BlueTraversalDerived", chainTo: Base, members: [
        [ be.ATTR, "own", 3, "_ownChild" ],
        [ be.PROP_RO, "child" ]
    ] });
    const root = new Derived();
    root.name = "root";
    root._baseChild = new Graph("base");
    root._ownChild = new Graph("derived");
    assert.deepEqual(names(root), ["root", "derived", "base"]);
});

test("Blue walks Carbon's chained table: an exposure that does not chain to its JavaScript parent walks none of its rows", () =>
{
    // EveChildExplosion extends EveChildContainer in both languages, but its exposure ends with EXPOSURE_END
    // (EveChildExplosion_Blue.cpp:148), so Carbon's Find never enters the container's rows (Find.h:72-94).
    class Base {}
    meta.decorateField(Base, "baseChild", type.rootRef(Graph));
    meta.define(Base, { name: "BlueTraversalUnchainedBase", members: [
        [ be.ATTR, "child", 3, "baseChild" ]
    ] });
    class Derived extends Base {}
    meta.decorateField(Derived, "ownChild", type.rootRef(Graph));
    meta.define(Derived, { name: "BlueTraversalUnchainedDerived", members: [
        [ be.ATTR, "own", 3, "ownChild" ]
    ] });
    const root = new Derived();
    root.name = "root";
    root.baseChild = new Graph("base");
    root.ownChild = new Graph("derived");
    assert.deepEqual(names(root), ["root", "derived"]);

    const all = [];
    const { BLUE, BLUE_IMPOSTER, CJS } = ClassInfo.RowMask;
    blue.traversal.Traverse(root, value => { all.push(value.name); }, { mask: BLUE | BLUE_IMPOSTER | CJS });
    assert.deepEqual(all, ["root", "derived"], "our walk reads every kind of row along the same chain");
});

test("a property row is passed over and indexed slots select their elements", () =>
{
    // A MAP_PROPERTY row has no size, so Carbon's walk never reads it (Find.h:78).
    class Slots
    {
        get visible() { throw new Error("property getter"); }
    }
    // An indexed row takes its array's item type.
    meta.decorateField(Slots, "slots", type.object.ref.array(Graph));
    meta.decorateField(Slots, "visible", type.rootRef(Graph));
    meta.define(Slots, { name: "BlueTraversalSlots", members: [
        [ be.PROP_RO, "visible" ],
        [ be.ATTR_INDEX, "visible", 3, 0, "slots" ],
        [ be.ATTR_INDEX, "other", 3, 1, "slots" ]
    ] });
    const root = new Slots();
    root.name = "root";
    root.slots = [new Graph("first"), new Graph("second")];
    assert.deepEqual(names(root), ["root", "first", "second"]);
});

test("an attribute over a throwing getter fails the walk", () =>
{
    // An attribute row is read at its member (Find.h:80); here that is its key, whose getter throws.
    class Accessed
    {
        get accessorStorage() { throw new Error("stored getter"); }
    }
    meta.decorateField(Accessed, "accessorStorage", type.rootRef(Graph));
    meta.define(Accessed, { name: "BlueTraversalAccessed", members: [
        [ be.ATTR, "stored", 3, "accessorStorage" ]
    ] });
    const root = new Accessed();
    root.name = "root";
    assert.throws(() => names(root), /stored getter/);
});

test("Carbon's stack walk handles a deep graph without recursion", () =>
{
    const root = new Graph("root");
    let tail = root;
    for (let i = 0; i < 12000; i++) tail = tail.child = new Graph("child");
    assert.equal(blue.FindReference(root, tail), true);
    // Carbon dereferences the object unchecked (Find.h:72).
    assert.throws(() => blue.EnumerateChildren(null, () => assert.fail("null object")), TypeError);
});

// GetResources walks the declared graph and visits a resource without entering it. The resource fixture declares
// edges to itself, which GetResources therefore never follows.
class Resource extends BlueAsyncRes
{
    child = null;
    list = [];

    constructor(name) { super(); this.name = name; }
}
meta.decorateField(Resource, "child", type.rootRef(Resource));
meta.decorateField(Resource, "list", type.list("BlueTraversalResource"));
meta.define(Resource, { name: "BlueTraversalResource", members: [
    [ be.ATTR, "child", 3 ],
    [ be.ATTR, "list", 3 ]
] });

test("list members collect each resource once, and never a resource's own dependencies", () =>
{
    class Holder { list = []; }
    meta.decorateField(Holder, "list", type.list("BlueTraversalResource"));
    meta.define(Holder, { name: "BlueTraversalResourceMembers" });
    const root = new Holder();
    const listed = new Resource("listed");
    const shared = new Resource("shared");
    const hidden = new Resource("hidden");
    listed.child = hidden;
    shared.list = [hidden];
    root.list = [listed, shared, shared];
    const out = ["stale"];
    assert.equal(blue.traversal.GetResources(root, out), out);
    assert.equal(out.length, 2);
    assert.deepEqual(new Set(out), new Set([listed, shared]));
});

test("runtime-only resource declarations are followed and collected once", () =>
{
    class Holder
    {
        child = null;
        _geometryRes = null;
        _sharedRes = null;

        constructor(name) { this.name = name; }
    }
    meta.decorateField(Holder, "child", type.rootRef("BlueTraversalRuntimeResourceHolder"));
    meta.decorateField(Holder, "_geometryRes", type.resource(Resource));
    meta.decorateField(Holder, "_sharedRes", type.resource(Resource));
    meta.define(Holder, { name: "BlueTraversalRuntimeResourceHolder" });
    const root = new Holder("root");
    const local = new Resource("local");
    const shared = new Resource("shared");
    const nested = new Resource("nested");
    root._geometryRes = local;
    root._sharedRes = shared;
    root.child = new Holder("branch");
    root.child._geometryRes = shared;
    root.child._sharedRes = nested;
    root.child.child = root;
    const out = ["stale"];
    assert.equal(blue.traversal.GetResources(root, out), out);
    assert.equal(out.length, 3);
    assert.deepEqual(new Set(out), new Set([nested, shared, local]));
});

test("resource references accept constructors and names without collecting impostors", () =>
{
    class Holder {}
    meta.decorateField(Holder, "ctor", type.rootRef(Resource));
    meta.decorateField(Holder, "named", type.rootRef("BlueTraversalResource"));
    meta.decorateField(Holder, "impostor", type.rootRef(Resource));
    meta.define(Holder, { name: "BlueTraversalResourceHolder", members: [
        [ be.ATTR, "ctor", 3 ],
        [ be.ATTR, "named", 3 ],
        [ be.ATTR, "impostor", 3 ]
    ] });
    const root = new Holder();
    root.ctor = new Resource("constructor");
    root.named = new Resource("name");
    root.impostor = null;
    assert.deepEqual(new Set(blue.traversal.GetResources(root, [])), new Set([root.ctor, root.named]));
    // An object of another class in the slot is refused.
    root.impostor = new Graph("impostor");
    assert.throws(() => blue.traversal.GetResources(root, []), /not assignable/);
});

test("declared resource collections do not spread unbounded results into call arguments", () =>
{
    class ListHolder { list = []; }
    meta.decorateField(ListHolder, "list", type.list("BlueTraversalResource"));
    meta.define(ListHolder, { name: "BlueTraversalResourceListHolder" });
    const root = new ListHolder();
    const items = Array.from({ length: 150000 }, (_, index) => new Resource(String(index)));
    root.list = items;
    const result = blue.traversal.GetResources(root, []);
    assert.equal(result.length, items.length);
    assert.equal(new Set(result).size, items.length);
});
