import { blue, IRoot } from "../../npm/dist/blue/index.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { type, meta, be } from "../../npm/dist/blue/exposure/index.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { IListNotify } from "../../npm/dist/blue/exposure/interfaces/IListNotify.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";

const NOTIFIED = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST | EDITFLAGS.NOTIFY;
const PERSISTED = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST;

/**
 * Defines a class whose events come from its own exposure table alone: the interfaces it maps, its rows, each
 * `[ key, type, flags ]` (a notified float32 `value` when none are given), and its exposure parent when it has one.
 * Carbon's define gives the class its own table even when it maps nothing (EXPOSURE_BEGIN_IMP,
 * BlueExposureMacrosPython.h:31-42), so a JS parent's mappings never stand in for it.
 */
function defineEvents(ctor, name, interfaces, members = [ [ "value", type.float32, NOTIFIED ] ], chainTo = undefined)
{
    for (const [ key, declared ] of members) meta.decorateField(ctor, key, declared);
    be.define({
        name,
        interfaces: [ ...interfaces ],
        members: members.map(([ key, , flags ]) => [ meta.ATTR, key, flags ]),
        ...(chainTo === undefined ? {} : { chainTo })
    })(ctor);
}

test("a schema-mapped initializer runs through direct graph creation without duplicated event flags", () =>
{
    class Started
    {
        value = 0;
        events = [];
        Initialize() { this.events.push([ "initialize", this.value ]); return true; }
    }
    meta.decorateField(Started, "value", type.float32);
    meta.define({ name: "GraphInterfaceStarted", interfaces: [ IInitialize ], members: [ [ meta.ATTR, "value", PERSISTED ] ] })(Started);

    const made = blue.classes.graph.ClassFrom(Started, { value: 7 });
    assert.equal(made.value, 7);
    assert.deepEqual(made.events, [ [ "initialize", 7 ] ]);
});

test("mapped notifications observe all written values and respect equal and quiet edits", () =>
{
    class Observed extends ICjsGraphRoot
    {
        value = 0;
        quiet = 0;
        events = [];
        _OnNotifyMember(name) { this.events.push([ name, this.value, this.quiet ]); return true; }
    }
    defineEvents(Observed, "GraphInterfaceObserved", [ INotify ], [ [ "value", type.float32, NOTIFIED ], [ "quiet", type.float32, PERSISTED ] ]);
    const made = Observed.from({ value: 2, quiet: 4 });
    // A new object without IInitialize hears its NOTIFY members once all are set (DictReader.cpp:157-168).
    assert.deepEqual(made.events, [ [ "value", 2, 4 ] ], "an object from values hears its NOTIFY members");
    made.events.length = 0;
    made.SetValues({ value: 7, quiet: 5 });
    assert.deepEqual(made.events, [ [ "value", 7, 5 ] ]);
    made.events.length = 0;
    assert.equal(made.SetValues({ value: 7 }), false);
    made.SetValues({ quiet: 8 });
    assert.deepEqual(made.events, []);
});

test("mapped initialization suppresses creation notifications, including when initialization is declined", () =>
{
    class Both extends ICjsGraphRoot
    {
        value = 0;
        events = [];
        Initialize() { this.events.push([ "initialize", this.value ]); return true; }
        _OnNotifyMember(name) { this.events.push([ "notify", name, this.value ]); return true; }
    }
    defineEvents(Both, "GraphInterfaceBoth", [ IInitialize, INotify ]);
    const made = Both.from({ value: 3 });
    assert.deepEqual(made.events, [ [ "initialize", 3 ] ]);
    const declined = Both.from({ value: 4 }, { skipInitialize: true });
    assert.equal(declined.value, 4);
    assert.deepEqual(declined.events, []);
    made.events.length = 0;
    made.SetValues({ value: 6 });
    assert.deepEqual(made.events, [ [ "notify", "value", 6 ] ]);
});

test("an explicit exposure chain supplies events while an own table suppresses inherited mappings and flags", () =>
{
    class Parent extends ICjsGraphRoot
    {
        value = 0;
        events = [];
        Initialize() { this.events.push("initialize"); return true; }
        _OnNotifyMember(name) { this.events.push(name); return true; }
    }
    defineEvents(Parent, "GraphInterfaceEventParent", [ IInitialize, INotify ]);
    class Chained extends Parent {}
    defineEvents(Chained, "GraphInterfaceEventChained", [], [], Parent);
    const chained = Chained.from({ value: 2 });
    assert.deepEqual(chained.events, [ "initialize" ]);
    chained.events.length = 0;
    chained.SetValues({ value: 3 });
    assert.deepEqual(chained.events, [ "value" ]);

    class Suppressed extends Parent {}
    defineEvents(Suppressed, "GraphInterfaceEventSuppressed", []);
    const suppressed = Suppressed.from({ value: 2 });
    suppressed.SetValues({ value: 3 });
    assert.deepEqual(suppressed.events, []);
});

test("native interface inheritance alone cannot authorize initialization", () =>
{
    class NativeOnly extends IInitialize
    {
        value = 0;
        events = [];
        Initialize() { this.events.push("initialize"); return true; }
    }
    defineEvents(NativeOnly, "GraphInterfaceNativeOnly", []);
    assert.deepEqual(blue.classes.graph.ClassFrom(NativeOnly, { value: 7 }).events, []);
});

for (const name of [ "INotify", "IInitialize" ])
{
    test(`an unregistered ${name} spelling is refused at the define`, () =>
    {
        class Spoof { static className = name; }
        class Observed { value = 0; }
        assert.throws(() => defineEvents(Observed, `GraphInterfaceSpoof${name}`, [ Spoof ]), /interfaces\[0\] is not a class registered under its own name\./);
    });
}

test("a list item without _guid is appended to the held plain array; Copier preserves plain array storage without an observer", () =>
{
    class Item extends IRoot { value = 0; }
    defineEvents(Item, "GraphInterfaceListItem", []);
    class Owner extends IRoot
    {
        items = [];
        events = [];
        OnListModified(event, key, key2, item, list) { this.events.push([ event, key, (item ?? {}).value ?? null, list.length ]); }
    }
    defineEvents(Owner, "GraphInterfaceListOwner", [ IListNotify ], [ [ "items", type.list("GraphInterfaceListItem"), PERSISTED ] ]);
    const made = Owner.from({ items: [ { value: 1 } ] });
    const held = made.items;
    assert.deepEqual(made.events, [], "a newly created owner fills an ordinary array without events");
    made.SetValues({ items: [ { value: 2 } ] });
    assert.equal(made.items, held);
    assert.deepEqual(made.items.map(item => item.value), [ 1, 2 ]);
    assert.deepEqual(made.events, [], "plain arrays carry no BlueList observer");
    const target = new Owner();
    const destination = target.items;
    assert.equal(new Copier().CopyTo(made, target), target);
    assert.equal(target.items, destination);
    assert.deepEqual(target.items.map(item => item.value), [ 1, 2 ]);
    assert.notEqual(target.items[0], made.items[0]);
    assert.deepEqual(target.events, [], "plain arrays carry no BlueList observer");

    class Omitted extends Owner {}
    defineEvents(Omitted, "GraphInterfaceListOmitted", [], [ [ "items", type.list("GraphInterfaceListItem"), PERSISTED ] ]);
    const omitted = new Omitted();
    omitted.SetValues({ items: [ { value: 4 } ] });
    assert.deepEqual(omitted.events, [], "an own table without IListNotify overrides a copied flag");
});

test("Blue declarations supply events through the shared interface record", () =>
{
    class Item { value = 0; }
    meta.decorateField(Item, "value", type.float32);
    meta.define(Item, { name: "GraphInterfaceBridgeItem", members: [
        [ be.ATTR, "value", EDITFLAGS.READWRITE | EDITFLAGS.PERSIST ]
    ] });
    class Owner extends ICjsGraphRoot
    {
        value = 0;
        items = [];
        events = [];
        Initialize() { this.events.push("initialize"); return true; }
        _OnNotifyMember(name) { this.events.push(name); return true; }
        OnListModified(event) { this.events.push(event); }
    }
    meta.decorateField(Owner, "value", type.float32);
    meta.decorateField(Owner, "items", type.list("GraphInterfaceBridgeItem"));
    meta.define(Owner, { name: "GraphInterfaceBridgeOwner", interfaces: [ IInitialize, INotify, IListNotify ], members: [
        [ be.ATTR, "value", NOTIFIED ],
        [ be.ATTR, "items", EDITFLAGS.PERSIST ]
    ] });
    const made = Owner.from({ value: 1 });
    assert.deepEqual(made.events, [ "initialize" ]);
    made.events.length = 0;
    made.SetValues({ value: 2, items: [ { value: 3 } ] });
    assert.equal(made.items[0].value, 3);
    assert.deepEqual(made.events, [ "value" ], "a plain array carries no BlueList observer; only the NOTIFY member is told");
});
