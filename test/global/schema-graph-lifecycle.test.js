import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import assert from "node:assert/strict";
import test from "node:test";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { be } from "../../npm/dist/blue/exposure/index.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { blue } from "../../npm/dist/blue/index.js";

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
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { BlueAsyncRes } from "../../npm/dist/blue/resman/BlueAsyncRes.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";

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
}

function fixture()
{
    const prefix = `ModelBlueForwarding${++fixtureId}`;
    const calls = [];
    class Leaf
    {
        child = null;
        constructor(name = "leaf") { this.name = name; }
        Initialize() { calls.push(this.name); }
    }
    meta.decorateField(Leaf, "child", type.rootRef(Leaf));
    meta.define(Leaf, { name: `${prefix}Leaf`, interfaces: [ IInitialize ], members: [
    [ be.ATTR, "child", 3 ]
  ] });
    class Plain
    {
        name = "plain";
        child = new Leaf("behindPlain");
        Initialize() { assert.fail("plain objects must not enter legacy initialization"); }
    }
    meta.decorateField(Plain, "child", type.rootRef(Leaf));
    meta.define(Plain, { name: `${prefix}Plain`, members: [
    [ be.ATTR, "child", 3 ]
  ] });
    class Resource extends BlueAsyncRes
    {
        name = "resource";
        dependency = null;
        Initialize() { assert.fail("resources must not enter legacy initialization"); }
    }
    meta.decorateField(Resource, "dependency", type.rootRef(Resource));
    meta.define(Resource, { name: `${prefix}Resource`, members: [
    [ be.ATTR, "dependency", 3 ]
  ] });
    class Root
    {
        name = "root";
        child = new Leaf("owned");
        plain = new Plain();
        resource = new Resource();
        list = [new Leaf("listA"), new Leaf("listB")];
        borrowed = new Leaf("borrowed");
        Initialize() { calls.push(this.name); }
    }
    meta.decorateField(Root, "child", type.rootRef(Leaf));
    meta.decorateField(Root, "plain", type.rootRef(Plain));
    meta.decorateField(Root, "resource", type.rootRef(`${prefix}Resource`));
    meta.decorateField(Root, "list", type.list(Leaf));
    meta.decorateField(Root, "borrowed", type.rootRef(Leaf));
    meta.define(Root, { name: `${prefix}Root`, interfaces: [ IInitialize ], members: [
    [ be.ATTR, "child", 3 ],
    [ be.ATTR, "plain", 3 ],
    [ be.ATTR, "resource", 3 ],
    [ be.ATTR, "list", 3 ],
    [ be.ATTR, "borrowed", 3 ]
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
    const root = blue.classes.graph.ClassFrom(Root, {});
    assert.deepEqual(calls, ["root"], "constructor-owned defaults are borrowed; only the reader-created root initializes");
    assert.deepEqual(publicNames(root), ["root", "owned", "plain", "behindPlain", "resource", "listA", "listB", "borrowed"]);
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
    meta.decorateField(Base, "base", type.rootRef(Leaf));
    meta.define(Base, { name: `${prefix}Base`, interfaces: [ IInitialize ], members: [
    [ be.ATTR, "base", 3 ]
  ] });
    class Derived extends Base { derived = new Leaf("derived"); }
    meta.decorateField(Derived, "derived", type.rootRef(Leaf));
    meta.define(Derived, { name: `${prefix}Derived`, chainTo: Base, members: [
    [ be.ATTR, "derived", 3 ]
  ] });
    // Carbon walks the parent's rows only through EXPOSURE_CHAINTO (Find.h:72-94).
    const root = blue.classes.graph.ClassFrom(Derived, {});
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
    // A subclass keeps its parent's interfaces only through EXPOSURE_CHAINTO (BlueClasses.cpp:376-400).
    meta.define(Overridden, { name: `${prefix}Overridden`, chainTo: Root });
    const root = blue.classes.graph.ClassFrom(Overridden, {});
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
    meta.define(Overridden, { name: `${prefix}ResourceOverride`, chainTo: Root });
    const root = new Overridden();
    const dependency = new Resource();
    dependency.name = "dependency";
    root.resource.dependency = dependency;
    dependency.dependency = root.resource;
    root._geometryRes = dependency;
    // The override chains to Root, so the walk reads Root's rows and its own: it collects Root's resource and the
    // override's runtime resource once each. It enters neither, so the resources' links to each other are not followed.
    const out = ["stale"];
    assert.equal(blue.traversal.GetResources(root, out), out);
    assert.deepEqual(out, blue.traversal.GetResources(root, []));
    assert.deepEqual(new Set(out), new Set([root.resource, dependency]));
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
    assert.ok(blue.classes.graph.ClassFrom(ReturnsFalse, {}) instanceof ReturnsFalse);
    assert.throws(() => blue.classes.graph.ClassFrom(Throws, {}), /fixture initialization error/);
});

test("method presence alone never opts a plain class into reader initialization", () =>
{
    class Unmapped { Initialize() { assert.fail("unmapped hook called"); } }
    meta.define(Unmapped, { name: "ReaderUnmappedInitializer" });
    assert.ok(blue.classes.graph.ClassFrom(Unmapped, {}) instanceof Unmapped);
});

test("class registration hands the graph a class's own _Destructor; OnDestruct is found by dispatch", () =>
{
    const calls = [];
    class Base extends IRoot { OnDestruct() { calls.push("Base.OnDestruct"); } _Destructor() { calls.push("~Base"); } }
    class Owner extends Base { _Destructor() { calls.push("~Owner"); } }
    meta.define(Base, { name: "LifetimeDestructorBase" });
    meta.define(Owner, { name: "LifetimeDestructorOwner" });
    const owner = new Owner();
    blue.desMan.FinalDelete(owner);
    assert.deepEqual(calls, ["~Owner", "~Base"]);
    assert.equal(owner.Destruct(), false, "FinalDelete leaves it ended");
    calls.length = 0;
    new Owner().Destruct();
    assert.deepEqual(calls, ["Base.OnDestruct", "~Owner", "~Base"]);
});

test("an explicit secondary-base method does not copy teardown, so its _Destructor runs once", () =>
{
    const calls = [];
    class Second { OnDestruct() { calls.push("Second.OnDestruct"); } _Destructor() { calls.push("~Second"); } Shared() {} }
    class Owner extends IRoot { Shared() { return Second.prototype.Shared.call(this); } }
    meta.define("LifetimeInheritSecond")(Second);
    meta.define({ name: "LifetimeInheritOwner", inherit: [ Second ] })(Owner);
    assert.equal(Object.hasOwn(Owner.prototype, "Shared"), true);
    assert.equal(Object.hasOwn(Owner.prototype, "_Destructor"), false);
    assert.equal(Object.hasOwn(Owner.prototype, "OnDestruct"), false);
    const owner = new Owner();
    blue.desMan.FinalDelete(owner);
    assert.deepEqual(calls, ["~Second"]);
    assert.equal(owner.Destruct(), false, "FinalDelete leaves it ended");
    calls.length = 0;
    // OnDestruct is one method on the object's own prototype chain; a second base's is not copied, so not called.
    new Owner().Destruct();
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
    assert.equal("OnDestruct" in object, false, "IRoot defines no OnDestruct");
    assert.equal(object.Destruct(), true);
    assert.equal(object.IsDestructed(), true);
    assert.equal(object.Destruct(), false);
    assert.deepEqual(calls, ["~Blue"]);

    // A second object keeps its own state: it reads as alive until it is destructed.
    const second = new Blue();
    assert.equal(second.IsDestructed(), false);
    assert.equal(second.Destruct(), true);
    assert.equal(second.IsDestructed(), true);

    // A class that is no IRoot gets no Destruct from registration; the graph's own door ends it, if it declares destruct.
    class Plain { _Destructor() { calls.push("~Plain"); } }
    meta.define(Plain, { name: "LifetimeIRootPlain" });
    assert.equal("Destruct" in Plain.prototype, false);
    assert.equal("IsDestructed" in Plain.prototype, false);
    const plain = new Plain();
    assert.equal(blue.desMan._End(plain), true);
    assert.equal(blue.desMan._End(plain), false, "it ended once");
    assert.deepEqual(calls, ["~Blue", "~Blue", "~Plain"]);
});

test("registered lifetimes keep bodies and ancestry without capability policy", () =>
{
    assert.equal(Object.hasOwn(ClassInfo.exposeToBlue(IRoot).lifetime, "capabilities"), false);
    class Blue extends IRoot {}
    meta.define(Blue, { name: "NoCapabilityIRoot" });
    assert.equal(new Blue().Destruct(), true);
    class Value { _Destructor() {} }
    meta.define(Value, { name: "NoCapabilityPlain" });
    assert.doesNotThrow(() => blue.desMan.FinalDelete(new Value()));
    class Inert {}
    meta.define(Inert, { name: "NoCapabilityInert" });
    assert.deepEqual(ClassInfo.exposeToBlue(Inert).compiled.teardown.destructors, []);
    class Obsolete {}
    assert.throws(() => meta.define(Obsolete, { name: "RetiredCapability", capabilities: ["destruct"] }), /capabilities/);
});

test("initialize: false builds without Initialize alike through the graph and DictReader, as LDOBJ_DONT_INITIALIZE does", async () =>
{
  const { DictReader } = await import("../../npm/dist/blue/formats/graph/DictReader.js");
  const { INotify } = await import("../../npm/dist/blue/exposure/interfaces/INotify.js");
  const calls = [];
  class InitLeaf { value = 0; Initialize() { calls.push(`leaf.Initialize ${this.value}`); } OnModified(name) { calls.push(`leaf.OnModified ${name}`); } }
  meta.decorateField(InitLeaf, "value", type.int32);
  meta.define(InitLeaf, { name: "LifecycleInitLeaf", interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "value", 23 ]
  ] });
  class InitRoot { child = null; Initialize() { calls.push("root.Initialize"); } }
  meta.decorateField(InitRoot, "child", type.rootRef("LifecycleInitLeaf"));
  meta.define(InitRoot, { name: "LifecycleInitRoot", interfaces: [ IInitialize ], members: [
    [ be.ATTR, "child", 19 ]
  ] });
  const values = { _type: "LifecycleInitRoot", child: { _type: "LifecycleInitLeaf", value: 3 } };
  const run = build => { calls.length = 0; const root = build(); return { calls: calls.slice().sort(), value: root.child.value }; };

  // Carbon (BlueResMan.cpp:780, DictReader.cpp:85-94, 163-169): no Initialize, and an IInitialize class is not told per member.
  const graphOff = run(() => blue.classes.graph.ClassFrom(InitRoot, values, { skipInitialize: true }));
  const readerOff = run(() => Object.assign(new DictReader(), { doInitialize: false }).CreateObject(values, InitRoot));
  assert.deepEqual(graphOff, { calls: [], value: 3 });
  assert.deepEqual(readerOff, graphOff);

  const graphOn = run(() => blue.classes.graph.ClassFrom(InitRoot, values));
  const readerOn = run(() => new DictReader().CreateObject(values, InitRoot));
  assert.deepEqual(graphOn, { calls: [ "leaf.Initialize 3", "root.Initialize" ], value: 3 });
  assert.deepEqual(readerOn, graphOn);
});

test("initialize: false also leaves an IInitialize object a load reads into untold, as Carbon's reader does", async () =>
{
  const { DictReader } = await import("../../npm/dist/blue/formats/graph/DictReader.js");
  const { INotify } = await import("../../npm/dist/blue/exposure/interfaces/INotify.js");
  const calls = [];
  class HeldLeaf { value = 0; Initialize() { calls.push("leaf.Initialize"); } OnModified(name) { calls.push(`leaf.OnModified ${name}`); } }
  meta.decorateField(HeldLeaf, "value", type.int32);
  meta.define(HeldLeaf, { name: "LifecycleHeldLeaf", interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "value", 23 ]
  ] });
  // The constructor builds the child, so a load reads into it rather than creating one.
  class HeldRoot { child = new HeldLeaf(); }
  meta.decorateField(HeldRoot, "child", type.object.embed("LifecycleHeldLeaf"));
  meta.define(HeldRoot, { name: "LifecycleHeldRoot", members: [
    [ be.ATTR, "child", 19 ]
  ] });
  const values = { _type: "LifecycleHeldRoot", child: { value: 4 } };
  const run = build => { calls.length = 0; const root = build(); return { calls: calls.slice(), value: root.child.value }; };

  // DictReader.cpp:163-169: an IInitialize class gets no per-member notification, Initialize or not.
  assert.deepEqual(run(() => blue.classes.graph.ClassFrom(HeldRoot, values, { skipInitialize: true })), { calls: [], value: 4 });
  assert.deepEqual(run(() => Object.assign(new DictReader(), { doInitialize: false }).CreateObject(values, HeldRoot)), { calls: [], value: 4 });
});

