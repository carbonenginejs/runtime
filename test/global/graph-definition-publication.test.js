import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { BeClasses } from "../../src/global/blueexposure/registry.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";

const be = CjsSchema.exposure;

test("a raw schema definition publishes shared graph rows immediately", () =>
{
    assert.equal(BeClasses, null);
    class Host
    {
        value = 0;
        privateValue = 0;
        _property = 0;
        get saved() { return this._property; }
        set saved(value) { this._property = value; }
    }
    CjsSchema.be.define(Host, { name: "GraphPublishedRawHost", fields: {
        value: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.uint32, CjsSchema.meta.ui.label("Value") ],
        saved: [ be.mapPropertyPersisted(), type.uint32 ],
        privateValue: [ type.uint32 ]
    } });
    assert.equal(CjsGraph.isDefined(Host), true);
    const info = ClassInfo.exposeToBlue(Host);
    assert.equal(CjsGraph.getClassInfo(Host), info);
    const byName = new Map(info.declared.members.map(row => [ row.name, row ]));
    assert.deepEqual([...byName.keys()], [ "value", "privateValue", "saved" ]);
    for (const row of info.memberTable)
    {
        assert.equal(byName.get(row.name), row);
    }
    assert.ok(!info.memberTable.includes(byName.get("privateValue")));
    assert.equal(info.compiled.ui, null, "presentation stays lazy");
    assert.deepEqual(CjsGraph.getClassUIInfo(Host).members.value, { label: "Value" });

    const host = CjsGraph.from(Host, { value: 7, saved: 4 });
    assert.equal(host.saved, 4);
    assert.equal(CjsGraph.set(host, { value: 8 }).value, 8);
    assert.deepEqual(CjsGraph.get(host), { value: 8, saved: 4 });
    assert.deepEqual(CjsGraph.get(CjsGraph.clone(host)), { value: 8, saved: 4 });
    assert.equal(BeClasses, null);
});

test("graph publication tracks a late exposure parent on the same record", () =>
{
    class Parent { inherited = 0; }
    class Child extends Parent { value = 0; }
    CjsSchema.be.chainTo(Parent)(Child);
    CjsSchema.be.define(Child, { name: "GraphPublishedRawChild", fields: {
        value: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.uint32 ]
    } });

    const info = CjsGraph.getClassInfo(Child);
    const child = CjsGraph.from(Child, { value: 3 });
    assert.deepEqual(CjsGraph.get(child), { value: 3 });
    CjsSchema.be.define(Parent, { name: "GraphPublishedRawParent", fields: {
        inherited: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.uint32 ]
    } });

    assert.equal(CjsGraph.getClassInfo(Child), info);
    assert.equal(info.parentClassInfo, ClassInfo.exposeToBlue(Parent));
    assert.ok(info.compiled.members.includes(info.parentClassInfo.memberTable[0]));
    assert.equal(CjsGraph.set(child, { inherited: 6 }).inherited, 6);
    assert.deepEqual(CjsGraph.get(child), { value: 3, inherited: 6 });
});

test("lifetime-only and standalone graph records retain their own publication paths", () =>
{
    class LifetimeOnly {}
    const lifetime = CjsGraph.defineLifetime(LifetimeOnly, { name: "GraphPublishedLifetimeOnly" });
    assert.equal(CjsGraph.hasLifetime(LifetimeOnly), true);
    assert.equal(CjsGraph.isDefined(LifetimeOnly), false);
    assert.equal(lifetime.declared, null);

    class Standalone { value = 0; }
    const standalone = CjsGraph.define(Standalone, { name: "GraphPublishedStandalone", members: [
        { name: "value", type: "uint32" }
    ] });
    assert.equal(CjsGraph.getClassInfo(Standalone), standalone);
    assert.equal(CjsGraph.from(Standalone, { value: 6 }).value, 6);
});

test("the compatibility graph publisher leaves the Blue exposure views in place", async () =>
{
    const { CjsBlueGraph } = await import("../../src/blue/formats/graph/CjsBlueGraph.js");
    const { BlueClasses } = await import("../../src/blue/exposure/BlueClasses.js");
    class Host { value = 0; }
    const name = "GraphPublishedCompatibilityHost";
    CjsSchema.be.define(Host, { name, fields: {
        value: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.uint32 ]
    } });
    const classes = new BlueClasses(), info = ClassInfo.exposeToBlue(Host);
    const table = info.memberTable, entries = info.entries, rtti = classes.GetRtti(info);
    assert.equal(CjsBlueGraph.define(Host, name), info);
    assert.equal(info.memberTable, table);
    assert.equal(info.entries, entries);
    assert.equal(classes.GetRtti(info), rtti);
    assert.equal(info.declared.members[0], table[0]);
});


test("explicit standalone values survive schema refresh after the compatibility bridge loads", async () =>
{
    const { CjsBlueGraph } = await import("../../src/blue/formats/graph/CjsBlueGraph.js");
    const { INotify } = await import("../../src/blue/exposure/INotify.js");
    class Host
    {
        original = 0;
        value = 0;
        events = [];
        OnModified(name) { this.events.push(name); return true; }
    }
    const name = "GraphPublishedExplicitOwner";
    CjsSchema.be.define(Host, { name, fields: {
        original: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.uint32 ]
    } });
    CjsGraph.define(Host, { name, members: [
        { name: "value", type: "uint32", flags: be.READWRITE | be.PERSIST | be.NOTIFY }
    ] });
    const info = CjsGraph.getClassInfo(Host), explicit = info.declared;
    CjsSchema.be.interface(INotify)(Host);
    assert.equal(info.declared, explicit);
    const host = new Host();
    CjsGraph.set(host, { value: 2 });
    assert.deepEqual(host.events, [ "value" ]);
    assert.deepEqual(CjsGraph.get(host), { value: 2 });

    CjsBlueGraph.define(Host, name);
    assert.notEqual(info.declared, explicit, "the explicit compatibility call still force-publishes schema values");
    assert.deepEqual(info.declared.members.map(row => row.name), [ "original" ]);
    const published = info.declared;
    CjsSchema.be.interface(INotify)(Host);
    assert.notEqual(info.declared, published, "automatic refresh resumes for the schema-owned projection");
    assert.equal(info.declared.members[0], info.memberTable[0]);
});
