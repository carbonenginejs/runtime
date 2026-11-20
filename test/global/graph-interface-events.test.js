import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import assert from "node:assert/strict";
import test from "node:test";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { CjsSchema, type, meta } from "../../src/blue/schema/index.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { IListNotify } from "../../src/blue/exposure/IListNotify.js";
import { BLUELISTEVENT, EDITFLAGS } from "../../src/global/consts/blue.js";

const NOTIFIED = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST | EDITFLAGS.NOTIFY;
const valueMembers = [ { name: "value", type: "float32", flags: NOTIFIED } ];

/** Declares exposure and values independently, without copying event eligibility into the values definition. */
function defineEvents(ctor, name, interfaces, definition = {})
{
    CjsSchema.exposure.mapInterface(...interfaces)(ctor);
    meta.define(ctor, { name });
    CjsGraph.define(ctor, { name, members: valueMembers, ...definition });
}

test("a schema-mapped initializer runs through direct graph creation without duplicated event flags", () =>
{
    class Started
    {
        value = 0;
        events = [];
        Initialize() { this.events.push([ "initialize", this.value ]); return true; }
    }
    meta.define(Started, { name: "GraphInterfaceStarted", interfaces: [ IInitialize ] });
    CjsGraph.define(Started, { name: "GraphInterfaceStarted", members: [ { name: "value", type: "float32" } ] });

    const made = CjsGraph.from(Started, { value: 7 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.equal(made.value, 7);
    assert.deepEqual(made.events, [ [ "initialize", 7 ] ]);
});

test("mapped notifications observe all written values and respect equal, quiet and skipped edits", () =>
{
    class Observed
    {
        value = 0;
        quiet = 0;
        events = [];
        OnModified(name) { this.events.push([ name, this.value, this.quiet ]); return true; }
    }
    defineEvents(Observed, "GraphInterfaceObserved", [ INotify ], {
        members: [ ...valueMembers, { name: "quiet", type: "float32" } ]
    });
    const made = CjsGraph.from(Observed, { value: 2, quiet: 4 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(made.events, [ [ "value", 2, 4 ] ]);
    made.events.length = 0;
    CjsGraph.set(made, { value: 7, quiet: 5 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(made.events, [ [ "value", 7, 5 ] ]);
    made.events.length = 0;
    assert.equal(CjsGraph.set(made, { value: 7 }, { allowedOrigins: ClassInfo.typedOrigins }), false);
    CjsGraph.set(made, { quiet: 8 }, { allowedOrigins: ClassInfo.typedOrigins });
    CjsGraph.set(made, { value: 9 }, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true });
    assert.equal(made.value, 9);
    assert.deepEqual(made.events, []);
});

test("mapped initialization suppresses creation notifications, including when initialization is declined", () =>
{
    class Both
    {
        value = 0;
        events = [];
        Initialize() { this.events.push([ "initialize", this.value ]); return true; }
        OnModified(name) { this.events.push([ "notify", name, this.value ]); return true; }
    }
    defineEvents(Both, "GraphInterfaceBoth", [ IInitialize, INotify ]);
    const made = CjsGraph.from(Both, { value: 3 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(made.events, [ [ "initialize", 3 ] ]);
    const declined = CjsGraph.from(Both, { value: 4 }, { allowedOrigins: ClassInfo.typedOrigins, initialize: false });
    assert.equal(declined.value, 4);
    assert.deepEqual(declined.events, []);
    assert.deepEqual(CjsGraph.from(Both, { value: 5 }, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true }).events, []);
    made.events.length = 0;
    CjsGraph.set(made, { value: 6 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(made.events, [ [ "notify", "value", 6 ] ]);
});

test("an explicit exposure chain supplies events while an own table suppresses inherited mappings and flags", () =>
{
    class Parent
    {
        value = 0;
        events = [];
        Initialize() { this.events.push("initialize"); return true; }
        OnModified(name) { this.events.push(name); return true; }
    }
    defineEvents(Parent, "GraphInterfaceEventParent", [ IInitialize, INotify ]);
    class Chained extends Parent {}
    CjsSchema.exposure.exposureChainTo(Parent)(Chained);
    defineEvents(Chained, "GraphInterfaceEventChained", [], { chainTo: "GraphInterfaceEventParent", members: [] });
    const chained = CjsGraph.from(Chained, { value: 2 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(chained.events, [ "initialize" ]);
    chained.events.length = 0;
    CjsGraph.set(chained, { value: 3 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(chained.events, [ "value" ]);

    class Suppressed extends Parent {}
    defineEvents(Suppressed, "GraphInterfaceEventSuppressed", [], { initialize: true, notify: true });
    const suppressed = CjsGraph.from(Suppressed, { value: 2 }, { allowedOrigins: ClassInfo.typedOrigins });
    CjsGraph.set(suppressed, { value: 3 }, { allowedOrigins: ClassInfo.typedOrigins });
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
    defineEvents(NativeOnly, "GraphInterfaceNativeOnly", [], { initialize: true });
    assert.deepEqual(CjsGraph.from(NativeOnly, { value: 7 }).events, []);
});

for (const spoofInitialize of [ false, true ])
{
    test(`an unregistered interface spelling cannot ${spoofInitialize ? "suppress" : "authorize"} notifications`, () =>
    {
        class Spoof { static className = spoofInitialize ? "IInitialize" : "INotify"; }
        class Observed
        {
            value = 0;
            events = [];
            Initialize() { this.events.push("initialize"); return true; }
            OnModified(name) { this.events.push(name); return true; }
        }
        defineEvents(Observed, `GraphInterfaceSpoof${spoofInitialize}`, spoofInitialize ? [ Spoof, INotify ] : [ Spoof ], {
            initialize: true, notify: true
        });
        assert.deepEqual(CjsGraph.from(Observed, { value: 1 }).events, spoofInitialize ? [ "value" ] : []);
        assert.deepEqual(CjsGraph.from(Observed, { value: 2 }, { initialize: false }).events, spoofInitialize ? [ "value" ] : []);
    });
}

test("mapped list notifications preserve the array and event order on live edits and copies", () =>
{
    class Item { value = 0; }
    defineEvents(Item, "GraphInterfaceListItem", []);
    class Owner
    {
        items = [];
        events = [];
        OnListModified(event, key, key2, item, list) { this.events.push([ event, key, item?.value ?? null, list.length ]); }
    }
    defineEvents(Owner, "GraphInterfaceListOwner", [ IListNotify ], {
        members: [ { name: "items", type: "list", edge: { kind: "ref", collection: true, type: Item } } ]
    });
    const made = CjsGraph.from(Owner, { items: [ { value: 1 } ] }, { allowedOrigins: ClassInfo.typedOrigins });
    const held = made.items;
    assert.deepEqual(made.events, [], "a newly created owner fills an ordinary array without events");
    CjsGraph.set(made, { items: [ { value: 2 } ] }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.equal(made.items, held);
    assert.deepEqual(made.events, [
        [ BLUELISTEVENT.BELIST_UNLOADSTART, 0, null, 1 ],
        [ BLUELISTEVENT.BELIST_INSERTED, 1, 2, 1 ]
    ]);
    made.events.length = 0;
    CjsGraph.set(made, { items: [ { value: 3 } ] }, { allowedOrigins: ClassInfo.typedOrigins, skipEvents: true });
    assert.deepEqual(made.events, []);
    const target = new Owner();
    CjsGraph.copy(made, target, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(target.events, [ [ BLUELISTEVENT.BELIST_LOADFINISHED, 0, null, 1 ] ]);

    class Omitted extends Owner {}
    defineEvents(Omitted, "GraphInterfaceListOmitted", [], {
        listNotify: true,
        members: [ { name: "items", type: "list", edge: { kind: "ref", collection: true, type: Item } } ]
    });
    const omitted = new Omitted();
    CjsGraph.set(omitted, { items: [ { value: 4 } ] }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(omitted.events, [], "an own table without IListNotify overrides a copied flag");
});

test("public exposure edits change event eligibility on already defined graph values", () =>
{
    class Edited
    {
        value = 0;
        events = [];
        Initialize() { this.events.push("initialize"); return true; }
        OnModified(name) { this.events.push(name); return true; }
    }
    defineEvents(Edited, "GraphInterfaceEdited", []);
    const held = CjsGraph.from(Edited, { value: 1 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(held.events, []);
    CjsSchema.exposure.mapInterface(INotify)(Edited);
    CjsGraph.set(held, { value: 2 }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.deepEqual(held.events, [ "value" ]);
    CjsSchema.exposure.mapInterface(IInitialize)(Edited);
    assert.deepEqual(CjsGraph.from(Edited, { value: 3 }, { allowedOrigins: ClassInfo.typedOrigins }).events, [ "initialize" ]);
});

test("Blue declarations supply events through the shared interface record", () =>
{
    class Item { value = 0; }
    meta.decorateField(Item, "value", CjsSchema.exposure.mapAttribute(EDITFLAGS.READWRITE | EDITFLAGS.PERSIST), type.float32);
    meta.define(Item, { name: "GraphInterfaceBridgeItem" });
    class Owner
    {
        value = 0;
        items = [];
        events = [];
        Initialize() { this.events.push("initialize"); return true; }
        OnModified(name) { this.events.push(name); return true; }
        OnListModified(event) { this.events.push(event); }
    }
    CjsSchema.exposure.mapInterface(IInitialize, INotify, IListNotify)(Owner);
    meta.decorateField(Owner, "value", CjsSchema.exposure.mapAttribute(NOTIFIED), type.float32);
    meta.decorateField(Owner, "items", CjsSchema.exposure.mapAttribute(EDITFLAGS.PERSIST), type.list("GraphInterfaceBridgeItem"));
    meta.define(Owner, { name: "GraphInterfaceBridgeOwner" });
    const made = CjsGraph.from(Owner, { value: 1 });
    assert.deepEqual(made.events, [ "initialize" ]);
    made.events.length = 0;
    CjsGraph.set(made, { value: 2, items: [ { value: 3 } ] });
    assert.deepEqual(made.events, [ BLUELISTEVENT.BELIST_INSERTED, "value" ]);
});
