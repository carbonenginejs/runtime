import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { type } from "../../src/blue/schema/index.js";
import { blue } from "../../src/blue/index.js";
import { GetResources } from "../../src/blue/getResources.js";
import { ResourceHandlerMode } from "../../src/global/consts/resourceHandlerMode.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

class Graph
{
    // Every declared member has its default: GetResources walks the declared graph and reads each one.
    child = null;
    list = null;
    map = null;
    set = null;
    embedded = null;
    weak = null;
    raw = null;
    unknown = null;
    untyped = null;
    numbers = null;

    constructor(name) { this.name = name; }
}
CjsSchema.define(Graph, {
    name: "BlueTraversalGraph",
    members: [
        { name: "child", key: "child", type: { kind: "rootRef", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "list", key: "list", type: { kind: "list", itemType: "BlueTraversalGraph" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "map", key: "map", type: { kind: "map", valueType: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "set", key: "set", type: { kind: "set", itemType: { kind: "rootRef", className: Graph } }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "embedded", key: "embedded", type: { kind: "root", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "weak", key: "weak", type: { kind: "rootWeak", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "raw", key: "raw", type: { kind: "rawStruct", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "unknown", key: "unknown", type: { kind: "unknown" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "untyped", key: "untyped", type: { kind: "root" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "numbers", key: "numbers", type: { kind: "list", itemType: "uint32" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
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

test("the filtered overload reports attributes, list items and map values separately (Find.h:66-137)", () =>
{
    const root = new Graph("root");
    root.child = new Graph("a");
    root.list = [new Graph("c"), new Graph("d")];
    root.map = new Map([["borrowed", new Graph("e")]]);
    const calls = [];
    blue.EnumerateChildren__Filter(root,
        (child, type, member, offset) => calls.push(["attribute", child.name, type, member.name, offset]),
        (child, index, member, list) => calls.push(["list", child.name, index, member.name, list === root.list]),
        (child, key, member, map) => calls.push(["dict", child.name, key, member.name, map === root.map]),
        member => member.name !== "map");
    assert.deepEqual(calls, [
        ["attribute", "a", Graph, "child", 0],
        ["list", "c", 0, "list", true],
        ["list", "d", 1, "list", true]
    ]);
});

test("native default is derived declarations before inherited storage, even under a live property", () =>
{
    class Base {}
    CjsSchema.define(Base, { name: "BlueTraversalBase", members: [
        { name: "child", key: "_baseChild", type: { kind: "rootRef", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ] });
    class Derived extends Base
    {
        get child() { throw new Error("live getter was invoked"); }
    }
    CjsSchema.define(Derived, { name: "BlueTraversalDerived", members: [
        { name: "own", key: "_ownChild", type: { kind: "rootRef", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ], properties: [
        { name: "child", key: "child", type: { kind: "rootRef", className: Graph }, property: { persisted: false }, exposure: { macro: "MAP_PROPERTY_READONLY", flags: 1 } }
    ] });
    CjsSchema.meta.exposureChainTo(Base)(Derived);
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
    CjsSchema.define(Base, { name: "BlueTraversalUnchainedBase", members: [
        { name: "child", key: "baseChild", type: { kind: "rootRef", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ] });
    class Derived extends Base {}
    CjsSchema.define(Derived, { name: "BlueTraversalUnchainedDerived", members: [
        { name: "own", key: "ownChild", type: { kind: "rootRef", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ] });
    const root = new Derived();
    root.name = "root";
    root.baseChild = new Graph("base");
    root.ownChild = new Graph("derived");
    assert.deepEqual(names(root), ["root", "derived"]);

    const all = [];
    blue.EnumerateChildren(root, child => all.push(child.name), ClassInfo.typedOrigins);
    assert.deepEqual(all, ["derived", "base"], "a caller of ours still walks every typed member");
});

test("stored aliases and indexed slots select backing data without accessor execution", () =>
{
    class Slots
    {
        get visible() { throw new Error("property getter"); }
        get accessorStorage() { throw new Error("incorrect stored getter"); }
    }
    CjsSchema.define(Slots, { name: "BlueTraversalSlots", members: [
        { name: "visible", key: "slots", index: 0, type: { kind: "rootRef", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "other", key: "slots", index: 1, type: { kind: "rootRef", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "ignored", key: "accessorStorage", type: { kind: "rootRef", className: Graph }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
    ], properties: [
        { name: "visible", key: "visible", type: { kind: "rootRef", className: Graph }, property: { persisted: false }, exposure: { macro: "MAP_PROPERTY_READONLY", flags: 1 } }
    ] });
    const root = new Slots();
    root.name = "root";
    root.slots = [new Graph("first"), new Graph("second")];
    assert.deepEqual(names(root), ["root", "first", "second"]);
});

test("declared Map/Set and Black record/array representations visit only data values", () =>
{
    const root = new Graph("root");
    const key = new Graph("never map keys");
    root.map = new Map([[key, new Graph("map1")], ["two", new Graph("map2")]]);
    root.set = new Set([new Graph("set1"), new Graph("set2")]);
    assert.deepEqual(names(root), ["root", "map1", "map2", "set1", "set2"]);
    root.map = Object.create({ inherited: new Graph("never inherited") });
    root.map.first = new Graph("record1");
    Object.defineProperty(root.map, "getter", { enumerable: true, get() { throw new Error("map getter"); } });
    root.map.second = new Graph("record2");
    root.set = [new Graph("array-set")];
    Object.defineProperty(root.set, 1, { get() { throw new Error("array getter"); } });
    assert.deepEqual(names(root), ["root", "record1", "record2", "array-set"]);
});

// A map whose values are lists of objects has no row form (a row holds one item type), so no class declares one.
test("opaque collection values do not expand", () =>
{
    class Nested {}
    CjsSchema.define(Nested, { name: "BlueTraversalNested", members: [
        { name: "opaque", key: "opaque", type: { kind: "map", valueType: { kind: "rawStruct" } }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
    ] });
    const root = new Nested();
    root.name = "root";
    root.opaque = { items: [new Graph("hidden")] };
    assert.deepEqual(names(root), ["root"]);
});

test("Carbon's stack walk handles a deep graph without recursion", () =>
{
    const root = new Graph("root");
    let tail = root;
    for (let i = 0; i < 12000; i++) tail = tail.child = new Graph("child");
    assert.equal(blue.FindReference(root, tail), true);
    assert.equal(blue.EnumerateChildren(null, () => assert.fail("null object")), undefined);
});

// GetResources walks the declared graph: each edge admits its declared class, and a class's rows are its own and
// its exposure chain's. So the resource fixture declares its own edges, to itself.
class Resource
{
    static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
    child = null;
    list = [];
    map = new Map();
    // The graph stores a set member as an array.
    set = [];

    constructor(name) { this.name = name; }
}
CjsSchema.define(Resource, {
    name: "BlueTraversalResource",
    members: [
        { name: "child", key: "child", type: { kind: "rootRef", className: Resource }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "list", key: "list", type: { kind: "list", itemType: "BlueTraversalResource" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "map", key: "map", type: { kind: "map", valueType: Resource }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "set", key: "set", type: { kind: "set", itemType: { kind: "rootRef", className: Resource } }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ]
});

test("resource root and recursive resource dependencies are collected once", () =>
{
    const root = new Resource("root");
    const child = new Resource("child");
    root.child = child;
    child.child = root;
    root.map = new Map([["shared", child], ["third", new Resource("third")]]);
    root.set = [child];
    const out = ["stale"];
    assert.equal(GetResources(root, out), out);
    assert.deepEqual(out.map(value => value.name), ["root", "child", "third"]);
    assert.deepEqual(GetResources(null, out), []);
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
    CjsSchema.decorateField(Holder, "child", type.rootRef("BlueTraversalRuntimeResourceHolder"));
    CjsSchema.decorateField(Holder, "_geometryRes", type.resource(Resource));
    CjsSchema.decorateField(Holder, "_sharedRes", type.resource(Resource));
    CjsSchema.define(Holder, { name: "BlueTraversalRuntimeResourceHolder" });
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
    assert.equal(GetResources(root, out), out);
    assert.equal(out.length, 3);
    assert.deepEqual(new Set(out), new Set([nested, shared, local]));
});

test("resource references accept constructors and names without collecting impostors", () =>
{
    class Holder {}
    CjsSchema.define(Holder, { name: "BlueTraversalResourceHolder", members: [
        { name: "ctor", key: "ctor", type: { kind: "rootRef", className: Resource }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "named", key: "named", type: { kind: "rootRef", className: "BlueTraversalResource" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "impostor", key: "impostor", type: { kind: "rootRef", className: Resource }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
    ] });
    const root = new Holder();
    root.ctor = new Resource("constructor");
    root.named = new Resource("name");
    root.impostor = null;
    assert.deepEqual(new Set(GetResources(root, [])), new Set([root.ctor, root.named]));
    // An object of another class in the slot is refused (graph plan § 5 item 12).
    root.impostor = new Graph("impostor");
    assert.throws(() => GetResources(root, []), /not assignable/);
});

test("declared resource collections do not spread unbounded results into call arguments", () =>
{
    const root = new Resource("root");
    const items = Array.from({ length: 150000 }, (_, index) => new Resource(String(index)));
    root.list = items;
    const result = GetResources(root, []);
    assert.equal(result.length, items.length + 1);
    assert.equal(new Set(result).size, items.length + 1);
});
