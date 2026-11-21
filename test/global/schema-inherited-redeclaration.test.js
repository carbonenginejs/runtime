import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

/** The UI fields a class's own row of a name has set. */
function rowUI(Type, name)
{
    const ui = ClassInfo.getData(Type).memberTable.find(row => row.name === name).ui;
    return Object.fromEntries(Object.entries(ui).filter(([ , value ]) => value !== null));
}
const be = CjsSchema.exposure;


test("a redeclared inherited member keeps every namespace it does not restate", () =>
{
    class Parent { glow = 1; }
    meta.define(Parent, { name: "InheritedRedeclarationParent", fields: {
        glow: [type.float32, be.mapAttribute(be.READWRITE | be.PERSIST), meta.ui({
            group: "Lighting"
        })]
    } });
    class Child extends Parent {}
    meta.define(Child, { name: "InheritedRedeclarationChild", fields: {
        glow: [meta.ui({
            description: "Glow strength"
        })]
    } });
    const member = CjsSchema.getSchema(Child).members.find(entry => entry.declaringClass === Child);
    assert.equal(member.edit.persist, true);
    assert.equal(member.edit.write, true);
    assert.equal(member.type.kind, "float32");
    assert.deepEqual(rowUI(Child, "glow"), { group: "Lighting", description: "Glow strength" });
    assert.equal(ClassInfo.getData(Child).memberTable[0].description, "Glow strength", "mDescription is the bag's");
    assert.deepEqual(rowUI(Parent, "glow"), { group: "Lighting" }, "the parent's row is not changed");
    assert.equal(member.name, "glow");
    assert.equal(member.key, "glow");
    assert.deepEqual(CjsGraph.get(new Child(), { full: true, persistOnly: true }), { glow: 1 }, "the persist flag survives");
});

test("a restated key overrides only that key, and merging reaches through several generations", () =>
{
    class Base { level = 0; }
    meta.define(Base, { name: "InheritedRedeclarationBase", fields: {
        level: [type.int32, be.mapAttribute(be.READWRITE | be.PERSIST), meta.ui({
            group: "General",
            widget: "int"
        })]
    } });
    class Middle extends Base {}
    meta.define(Middle, { name: "InheritedRedeclarationMiddle", fields: { level: [meta.ui({
        group: "Advanced"
    })] } });
    class Leaf extends Middle {}
    meta.define(Leaf, { name: "InheritedRedeclarationLeaf", fields: { level: [type.int32] } });
    const member = CjsSchema.getSchema(Leaf).members.find(entry => entry.declaringClass === Leaf);
    assert.deepEqual(rowUI(Leaf, "level"), { group: "Advanced", widget: "int" });
    assert.equal(member.edit.read, true);
    assert.equal(member.edit.persist, true);
    assert.equal(member.type.kind, "int32");
    const base = CjsSchema.getSchema(Base).members[0];
    assert.deepEqual(rowUI(Base, "level"), { group: "General", widget: "int" }, "the parent's own row is not changed");
    assert.equal(base.name, "level");
});

test("explicit member declarations are complete and do not merge inherited metadata", () =>
{
    class Parent { value = 0; }
    meta.define(Parent, { name: "InheritedExplicitParent", fields: {
        value: [type.int32, be.mapAttribute(be.READWRITE | be.PERSIST)]
    } });
    class Child extends Parent {}
    meta.define(Child, { name: "InheritedExplicitChild", members: [
        { name: "value", key: "value", type: { kind: "int32" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 1 }, edit: { read: true } }
    ] });
    const member = CjsSchema.getSchema(Child).members.find(entry => entry.declaringClass === Child);
    assert.deepEqual(member.edit, { read: true });
});
