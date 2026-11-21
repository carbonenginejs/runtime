import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import assert from "node:assert/strict";
import test from "node:test";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { meta, type } from "../../src/blue/schema/index.js";
import { blue } from "../../src/blue/index.js";

// Preorder over blue.EnumerateChildren, once per object.
function preorder(root)
{
    const visited = [], seen = new Set();
    const visit = value =>
    {
        if (seen.has(value)) return;
        seen.add(value);
        visited.push(value);
        const children = [];
        blue.EnumerateChildren(value, child => children.push(child));
        for (const child of children) visit(child);
    };
    if (root) visit(root);
    return visited;
}
import { GetResources } from "../../src/blue/getResources.js";
import { CjsGraph } from "../../src/global/graph/index.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import { ResourceHandlerMode } from "../../src/global/consts/resourceHandlerMode.js";
import { IRoot } from "../../src/blue/exposure/IRoot.js";

let fixtureId = 0;

function embeddedFillFixture(initializable, shape)
{
    const name = `LifecycleEmbeddedFill${++fixtureId}`;
    const calls = [];
    class Leaf
    {
        value = 0;
        unchanged = 0;
        Initialize() { calls.push({ object: this, method: "Initialize" }); }
        OnModified(member) { calls.push({ object: this, method: member }); }
    }
    const notified = meta.READWRITE | meta.PERSIST | meta.NOTIFY;
    meta.decorateField(Leaf, "value", type.int32);
    meta.decorateField(Leaf, "unchanged", type.int32);
    meta.define({
        name: `${name}Leaf`,
        interfaces: initializable ? [ IInitialize, INotify ] : [ INotify ],
        members: [ [ meta.ATTR, "value", notified ], [ meta.ATTR, "unchanged", notified ] ]
    })(Leaf);
    class Root
    {
        source = new Leaf();
        target = shape === "held" ? new Leaf() : shape === "rows" ? [] : null;
    }
    meta.decorateField(Root, "source", type.object.embed(`${name}Leaf`));
    meta.decorateField(Root, "target", shape === "rows" ? type.object.embed.array(`${name}Leaf`) : type.object.embed(`${name}Leaf`));
    meta.define({
        name,
        members: [ [ meta.ATTR, "source", meta.READWRITE | meta.PERSIST ], [ meta.ATTR, "target", meta.READWRITE | meta.PERSIST ] ]
    })(Root);
    return { Root, calls };
}

for (const initializable of [ true, false ])
{
    test(`embedded _ref fills preserve ${initializable ? "Initialize" : "OnModified"} completion`, async t =>
    {
        for (const shape of [ "held", "empty", "rows" ])
        {
            for (const initialize of [ true, false ])
            {
                for (const forward of [ true, false ])
                {
                    await t.test(`${shape}, initialize=${initialize}, forward=${forward}`, () =>
                    {
                        const { Root, calls } = embeddedFillFixture(initializable, shape);
                        const run = reference =>
                        {
                            calls.length = 0;
                            const source = { _id: 1, value: 7, unchanged: 0 };
                            const leaf = reference ? { _ref: 1 } : { value: 7, unchanged: 0 };
                            const target = shape === "rows" ? [ leaf ] : leaf;
                            const values = forward ? { target, source } : { source, target };
                            const root = CjsGraph.from(Root, values, { allowedOrigins: ClassInfo.typedOrigins, initialize });
                            const child = shape === "rows" ? root.target[0] : root.target;
                            assert.equal(child.value, 7);
                            assert.equal(child.unchanged, 0);
                            assert.notEqual(child, root.source, "embedded references copy values, not identity");
                            return calls.filter(call => call.object === child).map(call => call.method);
                        };
                        const expected = initializable ? initialize ? [ "Initialize" ] : [] : [ "value", "unchanged" ];
                        assert.deepEqual(run(false), expected, "ordinary sibling bag establishes the lifecycle");
                        assert.deepEqual(run(true), expected, "deferred fill must have the same lifecycle");
                    });
                }
            }
        }
    });
}

test("a live embedded _ref set keeps held notifications distinct from newly created placeholders", () =>
{
    for (const shape of [ "held", "empty", "rows" ])
    {
        for (const initializable of [ true, false ])
        {
            const { Root, calls } = embeddedFillFixture(initializable, shape);
            const root = new Root();
            const held = root.target;
            const values = { source: { _id: 1, value: 7 }, target: shape === "rows" ? [ { _ref: 1 } ] : { _ref: 1 } };
            CjsGraph.set(root, values, { allowedOrigins: ClassInfo.typedOrigins });
            const child = shape === "rows" ? root.target[0] : root.target;
            assert.equal(child.value, 7);
            if (shape === "held") assert.equal(child, held);
            const expected = shape === "held" ? [ "value" ] : initializable ? [ "Initialize" ] : [ "value", "unchanged" ];
            assert.deepEqual(calls.filter(call => call.object === child).map(call => call.method), expected);
            calls.length = 0;
            CjsGraph.set(root, values, { allowedOrigins: ClassInfo.typedOrigins });
            assert.deepEqual(calls, [], "an unchanged live fill notifies nothing");
        }
    }
});

function fixture()
{
    const prefix = `ModelBlueForwarding${++fixtureId}`;
    const calls = [];
    class Leaf
    {
        constructor(name = "leaf") { this.name = name; }
        Initialize() { calls.push(this.name); }
    }
    CjsSchema.exposure.mapInterface(IInitialize)(Leaf);
    meta.define(Leaf, { name: `${prefix}Leaf`, fields: [
        { name: "child", key: "child", type: { kind: "rootRef", className: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ] });
    class Plain
    {
        name = "plain";
        child = new Leaf("behindPlain");
        Initialize() { assert.fail("plain objects must not enter legacy initialization"); }
    }
    meta.define(Plain, { name: `${prefix}Plain`, fields: [
        { name: "child", key: "child", type: { kind: "rootRef", className: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ] });
    class Resource
    {
        static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
        name = "resource";
        dependency = null;
        Initialize() { assert.fail("resources must not enter legacy initialization"); }
    }
    meta.define(Resource, { name: `${prefix}Resource`, fields: [
        { name: "dependency", key: "dependency", type: { kind: "rootRef", className: Resource }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ] });
    class Root
    {
        name = "root";
        child = new Leaf("owned");
        plain = new Plain();
        resource = new Resource();
        list = [new Leaf("listA"), new Leaf("listB")];
        map = new Map([["item", new Leaf("map")]]);
        set = new Set([new Leaf("set")]);
        borrowed = new Leaf("borrowed");
        Initialize() { calls.push(this.name); }
    }
    CjsSchema.exposure.mapInterface(IInitialize)(Root);
    meta.define(Root, { name: `${prefix}Root`, fields: [
        { name: "child", key: "child", type: { kind: "rootRef", className: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "plain", key: "plain", type: { kind: "rootRef", className: Plain }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "resource", key: "resource", type: { kind: "rootRef", className: `${prefix}Resource` }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "list", key: "list", type: { kind: "list", itemType: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "map", key: "map", type: { kind: "map", valueType: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "set", key: "set", type: { kind: "set", itemType: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
        { name: "borrowed", key: "borrowed", type: { kind: "rootRef", className: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } },
    ] });
    return { prefix, Leaf, Plain, Resource, Root, calls };
}

function publicNames(root)
{
    return preorder(root).map(value => value.name);
}

test("public traversal crosses plain/resource/collection edges while construction initializes only newly created objects", () =>
{
    const { Root, calls } = fixture();
    const root = CjsGraph.from(getRegisteredClassName(Root), {});
    assert.deepEqual(calls, ["root"], "constructor-owned defaults are borrowed; only the reader-created root initializes");
    assert.deepEqual(publicNames(root), ["root", "owned", "plain", "behindPlain", "resource", "listA", "listB", "map", "set", "borrowed"]);
    assert.equal(root.plain.__state, undefined);
    assert.equal(root.resource.__state, undefined);
});

test("Find helpers follow cycles and shared objects once (Find.cpp:352-548)", () =>
{
    const { prefix, Root } = fixture();
    const root = new Root();
    root.child.child = root;
    root.list = [root.child];
    const names = publicNames(root);
    assert.equal(new Set(names).size, names.length, "each object once");
    assert.equal(blue.FindReference(root, root.plain.child), true);
    assert.equal(blue.FindReference(root.plain, root), false);
    assert.deepEqual(blue.FindInterface(root, `${prefix}Leaf`).includes(root.child), true);
});

test("public inherited traversal order is independent of reader ownership", () =>
{
    const { prefix, Leaf, calls } = fixture();
    class Base
    {
        name = "root";
        base = new Leaf("base");
        Initialize() { calls.push(this.name); }
    }
    meta.define(Base, { name: `${prefix}Base`, interfaces: [ IInitialize ], fields: [
        { name: "base", key: "base", type: { kind: "rootRef", className: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ] });
    class Derived extends Base { derived = new Leaf("derived"); }
    meta.exposureChainTo(Base)(Derived);
    meta.define(Derived, { name: `${prefix}Derived`, fields: [
        { name: "derived", key: "derived", type: { kind: "rootRef", className: Leaf }, exposure: { macro: "MAP_ATTRIBUTE", flags: 3 } }
    ] });
    // Carbon walks the parent's rows only through EXPOSURE_CHAINTO (Find.h:72-94).
    const root = CjsGraph.from(getRegisteredClassName(Derived), {});
    assert.deepEqual(calls, ["root"]);
    assert.deepEqual(publicNames(root), ["root", "derived", "base"]);
});

test("values initialization is independent of public Traverse overrides", () =>
{
    const { prefix, Root, calls } = fixture();
    class Overridden extends Root
    {
        Traverse() { assert.fail("values initialization called public Traverse"); }
    }
    meta.define(Overridden, { name: `${prefix}Overridden` });
    const root = CjsGraph.from(getRegisteredClassName(Overridden), {});
    assert.deepEqual(calls, ["root"]);
});

test("public resource collection forwards independently of Traverse overrides across plain/resource dependencies", () =>
{
    const { prefix, Root, Resource } = fixture();
    class Overridden extends Root
    {
        Traverse() { assert.fail("resource collection called public Traverse override"); }
    }
    meta.decorateField(Overridden, "_geometryRes", type.resource(Resource));
    meta.define(Overridden, { name: `${prefix}ResourceOverride` });
    const root = new Overridden();
    const dependency = new Resource();
    dependency.name = "dependency";
    root.plain.child = root.resource;
    root.resource.dependency = dependency;
    dependency.dependency = root.resource;
    root._geometryRes = dependency;
    const out = ["stale"];
    assert.equal(GetResources(root, out), out);
    assert.deepEqual(out, GetResources(root, []));
    assert.deepEqual(new Set(out), new Set([dependency, root.resource]));
    assert.equal(out.length, 2);
});

test("native initialization ignores a false return but propagates a thrown failure", () =>
{
    class ReturnsFalse { Initialize() { return false; } }
    class Throws { Initialize() { throw new Error("fixture initialization error"); } }
    for (const Type of [ReturnsFalse, Throws])
    {
        meta.define(Type, { name: "ReaderCompletion" + Type.name, interfaces: [ IInitialize ] });
    }
    assert.ok(CjsGraph.from("ReaderCompletionReturnsFalse", {}) instanceof ReturnsFalse);
    assert.throws(() => CjsGraph.from("ReaderCompletionThrows", {}), /fixture initialization error/);
});

test("method presence alone never opts a plain class into reader initialization", () =>
{
    class Unmapped { Initialize() { assert.fail("unmapped hook called"); } }
    meta.define(Unmapped, { name: "ReaderUnmappedInitializer" });
    assert.ok(CjsGraph.from("ReaderUnmappedInitializer", {}) instanceof Unmapped);
});

test("class registration hands the graph a class's own _Destructor; OnDestruct is found by dispatch", () =>
{
    const calls = [];
    class Base { OnDestruct() { calls.push("Base.OnDestruct"); return true; } _Destructor() { calls.push("~Base"); } }
    class Owner extends Base { _Destructor() { calls.push("~Owner"); } }
    meta.define(Base, { name: "LifetimeDestructorBase" });
    meta.define(Owner, { name: "LifetimeDestructorOwner", capabilities: [ "destruct" ] });
    const owner = new Owner();
    CjsGraph.finalDelete(owner);
    assert.deepEqual(calls, ["~Owner", "~Base"]);
    calls.length = 0;
    CjsGraph.destruct(owner);
    assert.deepEqual(calls, ["Base.OnDestruct", "~Owner", "~Base"]);
});

test("an inherit row copies neither teardown function, so a base's _Destructor runs once", () =>
{
    const calls = [];
    class Second { OnDestruct() { calls.push("Second.OnDestruct"); return true; } _Destructor() { calls.push("~Second"); } Shared() {} }
    class Owner {}
    meta.define("LifetimeInheritSecond")(Second);
    meta.inherit(Second)(Owner);
    meta.define({ name: "LifetimeInheritOwner", capabilities: [ "destruct" ] })(Owner);
    assert.equal(Object.hasOwn(Owner.prototype, "Shared"), true);
    assert.equal(Object.hasOwn(Owner.prototype, "_Destructor"), false);
    assert.equal(Object.hasOwn(Owner.prototype, "OnDestruct"), false);
    const owner = new Owner();
    CjsGraph.finalDelete(owner);
    assert.deepEqual(calls, ["~Second"]);
    calls.length = 0;
    // OnDestruct is one method on the object's own prototype chain; a second base's is not copied, so not called.
    CjsGraph.destruct(owner);
    assert.deepEqual(calls, ["~Second"]);
});

test("IRoot holds the graph state and its own Destruct, and nothing pastes one onto another class", () =>
{
    const calls = [];
    class Blue extends IRoot { _Destructor() { calls.push("~Blue"); } }
    meta.define(Blue, { name: "LifetimeIRootBlue" });

    const object = new Blue();
    assert.equal(Object.hasOwn(object, "__cjs"), true);
    assert.equal(object.__cjs, null);
    assert.equal(object.IsDestructed(), false);
    assert.equal(object.OnDestruct(), true, "IRoot's own OnDestruct refuses nothing");
    assert.equal(object.Destruct(), true);
    assert.equal(object.IsDestructed(), true);
    assert.equal(object.Destruct(), false);
    assert.deepEqual(calls, ["~Blue"]);

    // An object made without its constructor has no state field; it reads as alive and can still be destructed.
    const bare = Object.create(Blue.prototype);
    assert.equal(Object.hasOwn(bare, "__cjs"), false);
    assert.equal(bare.IsDestructed(), false);
    assert.equal(bare.Destruct(), true);
    assert.equal(bare.IsDestructed(), true);

    // A class that is no IRoot gets no Destruct from registration; the graph's own door ends it, if it declares destruct.
    class Plain { _Destructor() { calls.push("~Plain"); } }
    meta.define(Plain, { name: "LifetimeIRootPlain", capabilities: [ "destruct" ] });
    assert.equal("Destruct" in Plain.prototype, false);
    assert.equal("IsDestructed" in Plain.prototype, false);
    const plain = new Plain();
    assert.equal(CjsGraph.destruct(plain), true);
    assert.equal(CjsGraph.isDestructed(plain), true);
    assert.deepEqual(calls, ["~Blue", "~Blue", "~Plain"]);
});

test("capabilities are declared in a definition: IRoot declares once, and the graph checks them", () =>
{
    assert.deepEqual(ClassInfo.exposeToBlue(IRoot).lifetime.capabilities, [ "destruct" ]);

    // Below IRoot a class declares nothing and is destruct-capable along its base list.
    class Blue extends IRoot {}
    meta.define(Blue, { name: "CapabilityIRootBlue" });
    assert.deepEqual(ClassInfo.exposeToBlue(Blue).lifetime.capabilities, [], "a class's own declaration, not its bases'");
    assert.equal(new Blue().Destruct(), true);

    // Outside IRoot nothing is assumed.
    class Value { _Destructor() {} }
    meta.define(Value, { name: "CapabilityPlainValue" });
    assert.throws(() => CjsGraph.destruct(new Value()), /CapabilityPlainValue does not declare the destruct capability/);
    assert.doesNotThrow(() => CjsGraph.finalDelete(new Value()));

    // A class with nothing to end has no lifetime, and ending one runs nothing.
    class Inert {}
    meta.define(Inert, { name: "CapabilityInert" });
    assert.equal(CjsGraph.hasLifetime(Inert), false);
    assert.doesNotThrow(() => CjsGraph.finalDelete(new Inert()));
    assert.equal(CjsGraph.hasLifetime(Value), true);
    assert.throws(() => CjsGraph.destruct(new Inert()), /does not declare the destruct capability/);

    // A capability that does not exist is refused when the class is defined.
    class Bad {}
    assert.throws(() => meta.define(Bad, { name: "CapabilityBadName", capabilities: [ "fly" ] }), /unknown capability fly/);
    class Gone {}
    assert.throws(() => meta.define(Gone, { name: "CapabilityGone", capabilities: [ "values" ] }), /unknown capability values/, "values and events were removed");

    // An exposure bag carries the key as any definition does.
    class Bagged { _Destructor() {} }
    CjsSchema.exposure.define({ name: "CapabilityBagged", capabilities: [ "destruct" ] })(Bagged);
    assert.equal(CjsGraph.destruct(new Bagged()), true);
});

test("initialize: false builds without Initialize alike through the graph and DictReader, as LDOBJ_DONT_INITIALIZE does", async () =>
{
  const { DictReader } = await import("../../src/blue/formats/graph/DictReader.js");
  const { INotify } = await import("../../src/blue/exposure/INotify.js");
  const calls = [];
  class InitLeaf { value = 0; Initialize() { calls.push(`leaf.Initialize ${this.value}`); } OnModified(name) { calls.push(`leaf.OnModified ${name}`); } }
  CjsSchema.exposure.mapInterface(IInitialize)(InitLeaf);
  CjsSchema.exposure.mapInterface(INotify)(InitLeaf);
  meta.define(InitLeaf, { name: "LifecycleInitLeaf", members: [
    { name: "value", key: "value", type: { kind: "int32" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 23 }, edit: { persist: true, read: true, write: true, notify: true } }
  ] });
  class InitRoot { child = null; Initialize() { calls.push("root.Initialize"); } }
  CjsSchema.exposure.mapInterface(IInitialize)(InitRoot);
  meta.define(InitRoot, { name: "LifecycleInitRoot", members: [
    { name: "child", key: "child", type: { kind: "rootRef", className: "LifecycleInitLeaf" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { persist: true, read: true, write: true } }
  ] });
  const values = { _type: "LifecycleInitRoot", child: { _type: "LifecycleInitLeaf", value: 3 } };
  const run = build => { calls.length = 0; const root = build(); return { calls: calls.slice().sort(), value: root.child.value }; };

  // Carbon (BlueResMan.cpp:780, DictReader.cpp:85-94, 163-169): no Initialize, and an IInitialize class is not told per member.
  const graphOff = run(() => CjsGraph.from(InitRoot, values, { initialize: false }));
  const readerOff = run(() => new DictReader({ initialize: false }).CreateObject(values, InitRoot));
  assert.deepEqual(graphOff, { calls: [], value: 3 });
  assert.deepEqual(readerOff, graphOff);

  const graphOn = run(() => CjsGraph.from(InitRoot, values));
  const readerOn = run(() => new DictReader().CreateObject(values, InitRoot));
  assert.deepEqual(graphOn, { calls: [ "leaf.Initialize 3", "root.Initialize" ], value: 3 });
  assert.deepEqual(readerOn, graphOn);
});

test("initialize: false also leaves an IInitialize object a load reads into untold, as Carbon's reader does", async () =>
{
  const { DictReader } = await import("../../src/blue/formats/graph/DictReader.js");
  const { INotify } = await import("../../src/blue/exposure/INotify.js");
  const calls = [];
  class HeldLeaf { value = 0; Initialize() { calls.push("leaf.Initialize"); } OnModified(name) { calls.push(`leaf.OnModified ${name}`); } }
  CjsSchema.exposure.mapInterface(IInitialize)(HeldLeaf);
  CjsSchema.exposure.mapInterface(INotify)(HeldLeaf);
  meta.define(HeldLeaf, { name: "LifecycleHeldLeaf", members: [
    { name: "value", key: "value", type: { kind: "int32" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 23 }, edit: { persist: true, read: true, write: true, notify: true } }
  ] });
  // The constructor builds the child, so a load reads into it rather than creating one.
  class HeldRoot { child = new HeldLeaf(); }
  meta.define(HeldRoot, { name: "LifecycleHeldRoot", members: [
    { name: "child", key: "child", type: { kind: "root", className: "LifecycleHeldLeaf" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { persist: true, read: true, write: true } }
  ] });
  const values = { _type: "LifecycleHeldRoot", child: { value: 4 } };
  const run = build => { calls.length = 0; const root = build(); return { calls: calls.slice(), value: root.child.value }; };

  // DictReader.cpp:163-169: an IInitialize class gets no per-member notification, Initialize or not.
  assert.deepEqual(run(() => CjsGraph.from(HeldRoot, values, { initialize: false })), { calls: [], value: 4 });
  assert.deepEqual(run(() => new DictReader({ initialize: false }).CreateObject(values, HeldRoot)), { calls: [], value: 4 });
});

test("review: an aliased embedded target merges its bag and deferred fill once", () =>
{
    for (const initializable of [true, false])
    {
        for (const creating of [true, false])
        {
            for (const initialize of [true, false])
            {
                const name = `LifecycleReviewAlias${++fixtureId}`, calls = [];
                class Leaf
                {
                    value = 0;
                    Initialize() { calls.push([this, "Initialize", this.value]); }
                    OnModified(member) { calls.push([this, member, this.value]); }
                }
                meta.decorateField(Leaf, "value", type.int32);
                meta.define({
                    name: `${name}Leaf`,
                    interfaces: initializable ? [ IInitialize, INotify ] : [ INotify ],
                    members: [ [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST | meta.NOTIFY ] ]
                })(Leaf);
                let original;
                class Root
                {
                    source = new Leaf();
                    first = new Leaf();
                    target = this.first;
                    constructor() { original = this.target; }
                }
                for (const member of [ "source", "first", "target" ]) meta.decorateField(Root, member, type.object.embed(`${name}Leaf`));
                meta.define({
                    name,
                    members: [ "source", "first", "target" ].map(member => [ meta.ATTR, member, meta.READWRITE | meta.PERSIST ])
                })(Root);
                const values = { first: { value: 3 }, target: { _ref: 1 }, source: { _id: 1, value: 7 } };
                const root = creating ? CjsGraph.from(Root, values, { allowedOrigins: ClassInfo.typedOrigins, initialize }) : new Root();
                if (!creating) CjsGraph.set(root, values, { allowedOrigins: ClassInfo.typedOrigins, initialize });
                assert.equal(root.target, original);
                assert.equal(root.first, root.target);
                assert.equal(root.target.value, 7, "deferred fill is the last actual write");
                const notifications = calls.filter(call => call[0] === root.target).map(call => call.slice(1));
                const expected = creating && initializable
                    ? initialize ? [["Initialize", 7]] : []
                    : [["value", 7]];
                assert.deepEqual(notifications, expected);
            }
        }
    }
});
