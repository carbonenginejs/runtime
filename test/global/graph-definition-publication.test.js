import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { CjsSchema, type, meta } from "../../src/blue/schema/index.js";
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
    meta.decorateField(Host, "value", type.uint32, meta.ui({
        label: "Value"
    }));
    meta.decorateField(Host, "saved", type.uint32);
    meta.decorateField(Host, "privateValue", type.uint32);
    CjsSchema.exposure.define({ name: "GraphPublishedRawHost", members: [
        [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
        [ be.PROP_PERSISTED, "saved" ]
    ] })(Host);
    assert.equal(CjsGraph.isDefined(Host), true);
    const info = ClassInfo.exposeToBlue(Host);
    assert.equal(CjsGraph.getClassInfo(Host), info);
    const byName = new Map(info.compiled.ownMembers.map(row => [ row.name, row ]));
    // The member table's rows, then the typed field no row maps.
    assert.deepEqual([...byName.keys()], [ "value", "saved", "privateValue" ]);
    for (const row of info.memberTable)
    {
        assert.equal(byName.get(row.name), row);
    }
    assert.ok(!info.memberTable.includes(byName.get("privateValue")));
    assert.equal(byName.get("value").ui.label, "Value", "the bag is on the row");
    assert.equal(byName.get("saved").ui, null);

    const host = CjsGraph.from(Host, { value: 7, saved: 4 });
    assert.equal(host.saved, 4);
    assert.equal(CjsGraph.set(host, { value: 8 }).value, 8);
    assert.deepEqual(CjsGraph.get(host), { value: 8, saved: 4 });
    assert.deepEqual(CjsGraph.get(CjsGraph.clone(host)), { value: 8, saved: 4 });
    assert.equal(BeClasses, null);
});

test("a chain parent that is not defined yet refuses the define", () =>
{
    class Parent { inherited = 0; }
    class Child extends Parent { value = 0; }
    meta.decorateField(Child, "value", type.uint32);
    assert.throws(() => CjsSchema.exposure.define({ name: "GraphPublishedRawChild", chainTo: Parent, members: [
        [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
    ] })(Child), /GraphPublishedRawChild: its exposure parent is not defined/);
});

test("a lifetime-only record is not defined", () =>
{
    class LifetimeOnly {}
    CjsGraph.defineLifetime(LifetimeOnly, { name: "GraphPublishedLifetimeOnly" });
    assert.equal(CjsGraph.hasLifetime(LifetimeOnly), true);
    assert.equal(CjsGraph.isDefined(LifetimeOnly), false);
});

test("operational errors have no class records or Blue registrations", () =>
{
    const schema = new URL("../../src/blue/schema/CjsSchema.js", import.meta.url).href;
    const records = new URL("../../src/global/blueexposure/ClassInfo.js", import.meta.url).href;
    const registry = new URL("../../src/global/blueexposure/registry.js", import.meta.url).href;
    const errors = new URL("../../src/global/utils/errors/index.js", import.meta.url).href;
    execFileSync(process.execPath, [ "--input-type=module", "--eval", `
        import assert from "node:assert/strict";
        import ${JSON.stringify(schema)};
        import { ClassInfo } from ${JSON.stringify(records)};
        import { getRegisteredConstructor } from ${JSON.stringify(registry)};
        import { CjsError, CjsUnusedMethodError } from ${JSON.stringify(errors)};
        assert.equal(ClassInfo.getData(CjsError), null);
        assert.equal(ClassInfo.getData(CjsUnusedMethodError), null);
        assert.equal(getRegisteredConstructor("CjsError"), null);
        assert.equal(getRegisteredConstructor("CjsUnusedMethodError"), null);
        ClassInfo.rebuild();
        assert.equal(new CjsUnusedMethodError("Example", "Unused").className, "Example");
    ` ], { encoding: "utf8", timeout: 30000, windowsHide: true });
});
