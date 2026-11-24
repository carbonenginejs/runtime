import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import test from "node:test";
import assert from "node:assert/strict";
import { meta } from "../../npm/dist/blue/schema/index.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { meta as schemaMeta } from "../../npm/dist/blue/schema/index.js";
import { type } from "../../npm/dist/blue/schema/index.js";
import { Copier } from "../../npm/dist/blue/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { IInitialize } from "../../npm/dist/blue/exposure/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/INotify.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import "../../npm/dist/trinity/index.js";
import { composeStubResMan } from "../support/stubResMan.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
const { fieldType } = classRows(ClassInfo, carbonTypeOfEntry);

// A BlueStructureList record: a shared string at 0 and a float4 at 8, as
// Tr2ConstantEffectParameter lays it out.
class StructListRecord
{
    name = "";
    value = new Float32Array(4);
}
meta.decorateField(StructListRecord, "name", meta.struct.SHAREDSTRING_1(0));
meta.decorateField(StructListRecord, "value", meta.struct.FLOAT32_4(8));
meta.struct.define({ size: 24 })(StructListRecord);
be.define({ name: "StructListRecord", members: [
    [ be.ATTR, "name", be.PERSIST ],
    [ be.ATTR, "value", be.PERSIST ]
  ] })(StructListRecord);

class StructListOwner
{
    records = [];
}
meta.decorateField(StructListOwner, "records", type.structList("StructListRecord"));
be.define({ name: "StructListOwner", members: [
    [ be.ATTR, "records", be.PERSIST ]
  ] })(StructListOwner);

test("structList declares a BlueStructureList of its item class", () =>
{
    const field = fieldType(StructListOwner, "records");
    assert.equal(field.kind, "structList");
    assert.equal(field.className, "StructListRecord");
    assert.deepEqual(new StructListOwner().records, []);
    assert.throws(() => type.structList(""), /registered class name/);
});

test("Black reads a structure list with the item class's layout", () =>
{
    const entry = ClassInfo.exposeToBlue(StructListOwner).entries.get("records");
    assert.equal(entry.iid, "IBlueStructureList");
    assert.equal(entry.collection, "list");
    assert.equal(entry.structClass, "StructListRecord");
    assert.equal(entry.structure.size, 24);
    assert.equal(entry.structure.Item, StructListRecord);
    assert.deepEqual(entry.structure.fields.map(member => [member.name, member.offset]), [["name", 0], ["value", 8]]);
});

test("values build records as instances of the item class and refill them in place", () =>
{
    const owner = new StructListOwner();
    const source = { records: [{ name: "a", value: [1, 2, 3, 4] }, { name: "b", value: [5, 6, 7, 8] }] };
    assert.equal((CjsGraph.set(owner, source) !== false), true);
    assert.equal(owner.records.length, 2);
    assert.ok(owner.records.every(record => getRegisteredClassName(record.constructor) === "StructListRecord"));
    assert.equal(owner.records[1].name, "b");
    assert.deepEqual(Array.from(owner.records[0].value), [1, 2, 3, 4]);

    const list = owner.records, first = owner.records[0];
    assert.equal((CjsGraph.set(owner, source) !== false), false, "equal records are no change");
    source.records[0].value = [9, 2, 3, 4];
    assert.equal((CjsGraph.set(owner, source) !== false), true);
    assert.equal(owner.records, list, "the list keeps its identity");
    assert.equal(owner.records[0], first, "a record at the same index is filled in place");
    assert.equal(owner.records[0].value[0], 9);
    assert.equal(source.records[0].value[0], 9, "the source is never written");

    assert.equal((CjsGraph.set(owner, { records: [source.records[1]] }) !== false), true);
    assert.equal(owner.records.length, 1);
    assert.equal(owner.records[0].name, "b");
});

test("a live record is copied into the list, never shared", () =>
{
    const live = new StructListRecord();
    live.name = "live";
    live.value = [1, 1, 1, 1];
    const owner = new StructListOwner();
    CjsGraph.set(owner, { records: [live] });
    assert.notEqual(owner.records[0], live);
    assert.equal(owner.records[0].name, "live");
    owner.records[0].name = "changed";
    assert.equal(live.name, "live");
});

test("the Copier copies records by value, into the destination's records", () =>
{
    const source = new StructListOwner();
    CjsGraph.set(source, { records: [{ name: "a", value: [1, 2, 3, 4] }] });
    const copy = new Copier().CloneTo(source);
    assert.equal(copy.records.length, 1);
    assert.notEqual(copy.records[0], source.records[0]);
    assert.equal(copy.records[0].name, "a");
    assert.deepEqual(Array.from(copy.records[0].value), [1, 2, 3, 4]);
    copy.records[0].name = "b";
    assert.equal(source.records[0].name, "a");
});

test("values export records as plain values that read back", () =>
{
    const owner = new StructListOwner();
    CjsGraph.set(owner, { records: [{ name: "a", value: [1, 2, 3, 4] }] });
    const values = CjsGraph.get(owner, { full: true, persistOnly: false });
    const back = new StructListOwner();
    CjsGraph.set(back, values);
    assert.equal(back.records[0].name, "a");
    assert.deepEqual(Array.from(back.records[0].value), [1, 2, 3, 4]);
});

for (const forward of [false, true]) test(`struct-list ${forward ? "forward" : "backward"} references resolve by value and retain slots`, () =>
{
    const anchor = { _id: "record", name: "shared", value: [1, 2, 3, 4] };
    const source = { records: forward ? [{ _ref: "record" }, anchor] : [anchor, { _ref: "record" }] };
    const original = structuredClone(source);
    const owner = CjsGraph.from("StructListOwner", source);
    const list = owner.records, slots = [...list];
    assert.notEqual(slots[0], slots[1], "packed struct slots are not shared pointers");
    for (const record of slots)
    {
        assert.equal(record.name, "shared");
        assert.deepEqual(Array.from(record.value), [1, 2, 3, 4]);
    }
    assert.equal((CjsGraph.set(owner, source) !== false), false);
    assert.equal(owner.records, list);
    slots.forEach((slot, index) => assert.equal(owner.records[index], slot));
    anchor.name = "updated";
    assert.equal((CjsGraph.set(owner, source) !== false), true);
    assert.deepEqual(owner.records.map(record => record.name), ["updated", "updated"]);
    anchor.name = "shared";
    assert.deepEqual(source, original);
});

class StructReferenceRoot { first = null; second = null; }
schemaMeta.decorateField(StructReferenceRoot, "first", type.object.ref("StructListOwner"));
schemaMeta.decorateField(StructReferenceRoot, "second", type.object.ref("StructListOwner"));
schemaMeta.define(StructReferenceRoot, { name: "StructReferenceRoot", members: [
    [ be.ATTR, "first", be.PERSIST ],
    [ be.ATTR, "second", be.PERSIST ]
  ] });

for (const declarations of [false]) test(`struct references share the enclosing graph (${declarations ? "declared" : "values"})`, () =>
{
    const source = {
        first: { records: [{ _ref: "other" }] },
        second: { records: [{ _id: "other", name: "cross-owner", value: [4, 3, 2, 1] }] }
    };
    const root = declarations ? new DictReader().CreateObject(source, StructReferenceRoot)
        : CjsGraph.from("StructReferenceRoot", source);
    assert.equal(root.first.records[0].name, "cross-owner");
    assert.notEqual(root.first.records[0], root.second.records[0]);
    assert.deepEqual(Array.from(root.first.records[0].value), [4, 3, 2, 1]);
});

class StructReferenceLifecycle
{
    records = [];
    initialized = [];
    notifications = [];
    Initialize() { this.initialized.push(this.records.map(record => record.name)); }
    OnModified(name) { this.notifications.push([name, this.records.map(record => record.name)]); }
}
meta.decorateField(StructReferenceLifecycle, "records", type.structList("StructListRecord"));
be.define({ name: "StructReferenceLifecycle", interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "records", be.NOTIFY | be.PERSIST ]
  ] })(StructReferenceLifecycle);

for (const declarations of [false]) test(`struct references resolve before lifecycle (${declarations ? "declared" : "values"})`, () =>
{
    const source = { records: [{ _ref: "record" }, { _id: "record", name: "ready" }] };
    const owner = declarations ? new DictReader().CreateObject(source, StructReferenceLifecycle)
        : CjsGraph.from("StructReferenceLifecycle", source);
    assert.deepEqual(owner.initialized, [["ready", "ready"]]);
    for (const [, names] of owner.notifications) assert.deepEqual(names, ["ready", "ready"]);
    owner.notifications.length = 0;
    assert.equal((CjsGraph.set(owner, source) !== false), false);
    assert.deepEqual(owner.notifications, []);
    const changed = { records: [{ _ref: "record" }, { _id: "record", name: "changed" }] };
    assert.equal((CjsGraph.set(owner, changed) !== false), true);
    assert.deepEqual(owner.notifications, [["records", ["changed", "changed"]]]);
});

test("struct reference import rejects missing, duplicate and wrong-type anchors", () =>
{
    assert.throws(() => CjsGraph.from("StructListOwner", { records: [{ _ref: "missing" }] }), /Unresolved _ref/);
    assert.throws(() => CjsGraph.from("StructListOwner", { records: [{ _id: "same" }, { _id: "same" }] }), /Duplicate _id/);
    assert.throws(() => CjsGraph.from("StructListOwner", { _id: "owner", records: [{ _ref: "owner" }] }), /not assignable to StructListRecord/);
    assert.throws(() => CjsGraph.from("StructListOwner", { records: [{ _type: "StructListOwner" }] }), /not assignable to StructListRecord/);
});

test("new values-only owners notify after their struct references resolve", () =>
{
    class NotifiedStructOwner
    {
        records = [];
        notifications = [];
        OnModified(name) { this.notifications.push([name, this.records.map(record => record.name)]); }
    }
    meta.decorateField(NotifiedStructOwner, "records", type.structList("StructListRecord"));
    be.define({ name: "NotifiedStructOwner", interfaces: [ INotify ], members: [
    [ be.ATTR, "records", be.NOTIFY ]
  ] })(NotifiedStructOwner);
    const owner = CjsGraph.from("NotifiedStructOwner", {
        records: [{ _ref: "record" }, { _id: "record", name: "ready" }]
    });
    assert.deepEqual(owner.notifications, [["records", ["ready", "ready"]]]);
});

test("Tr2Effect shader options preserve referenced name and value", t =>
{
    const resources = composeStubResMan();
    t.after(() => resources.restore());
    for (const forward of [false, true])
    {
        const anchor = { _type: "Tr2ShaderOption", _id: "option", name: "SPACE_OBJECT_TRANSPARENCY", value: "OPAQUE" };
        const options = forward ? [{ _ref: "option" }, anchor] : [anchor, { _ref: "option" }];
        const effect = CjsGraph.from("Tr2Effect", { options });
        assert.notEqual(effect.options[0], effect.options[1]);
        assert.deepEqual(effect.options.map(option => [option.name, option.value]), [
            ["SPACE_OBJECT_TRANSPARENCY", "OPAQUE"], ["SPACE_OBJECT_TRANSPARENCY", "OPAQUE"]
        ]);
        assert.equal((CjsGraph.set(effect, { options }) !== false), false);
    }
});

// A load appends the bag's rows to the rows the list holds, as Carbon's DictReader does (DictReader.cpp:533-654,
// CE-240); a set into a live object writes them by position.
class StructListPrefilled
{
    records = [ Object.assign(new StructListRecord(), { name: "constructor" }) ];
}
meta.decorateField(StructListPrefilled, "records", type.structList("StructListRecord"));
be.define({ name: "StructListPrefilled", members: [
    [ be.ATTR, "records", be.PERSIST ]
  ] })(StructListPrefilled);

test("a load appends a structure list's rows after the constructor's, as Carbon's DictReader does", async () =>
{
    const { CjsGraph } = await import("../../npm/dist/global/graph/index.js");
    const source = { _type: "StructListPrefilled", records: [ { name: "a" }, { name: "b" } ] };

    const read = new DictReader().CreateObject(source, StructListPrefilled);
    assert.deepEqual(read.records.map(record => record.name), [ "constructor", "a", "b" ], "DictReader");

    const built = CjsGraph.from(StructListPrefilled, source);
    assert.deepEqual(built.records.map(record => record.name), [ "constructor", "a", "b" ], "the graph");

    const live = new StructListPrefilled();
    CjsGraph.set(live, { records: [ { name: "x" } ] });
    assert.deepEqual(live.records.map(record => record.name), [ "x" ], "a set writes by position");
});

test("equal deferred rows settle through nested owners and an id map", () =>
{
    const source = {
        first: { records: [{ _ref: "row" }, { _id: "row", name: "ready" }] }
    };
    const root = CjsGraph.from("StructReferenceRoot", source);
    const held = root.first.records.slice();
    assert.equal(CjsGraph.set(root, source, { idMap: new Map() }), false);
    assert.deepEqual(root.first.records, held);
    source.first.records[1].name = "changed";
    assert.notEqual(CjsGraph.set(root, source), false);
    assert.deepEqual(root.first.records.map(row => row.name), ["changed", "changed"]);
    assert.equal(CjsGraph.set(root, source), false);
});

test("deferred rows compare after a later owner's source is written", () =>
{
    const source = {
        first: { records: [{ _ref: "row" }] },
        second: { records: [{ _id: "row", name: "old" }] }
    };
    const root = CjsGraph.from("StructReferenceRoot", source);
    assert.equal(CjsGraph.set(root, source), false);
    source.second.records[0].name = "new";
    assert.notEqual(CjsGraph.set(root, source), false);
    assert.equal(root.first.records[0].name, "new");
    assert.equal(CjsGraph.set(root, source), false);
});

// DictReader reads a structure list's fields from the list's BlueStructureDefinition (DictReader.cpp:559-652): a field
// needs no row (Tr2TimelineEntry has none) and no PERSIST (Tr2UpscalingTechniqueInfo's rows are READWRITE).
test("DictReader reads Tr2TimelineController entries, whose fields have no rows", () =>
{
    const timeline = new DictReader().CreateObject({ _type: "Tr2TimelineController", entries: [ { startTime: 1, endTime: 2, trackID: 3 } ] });
    assert.deepEqual(timeline.entries.map(entry => [ entry.startTime, entry.endTime, entry.trackID ]), [ [ 1, 2, 3 ] ]);
});

class StructListTechniques
{
    techniques = [];
}
meta.decorateField(StructListTechniques, "techniques", type.structList("Tr2UpscalingTechniqueInfo"));
be.define({ name: "StructListTechniques", members: [
    [ be.ATTR, "techniques", be.PERSIST ]
  ] })(StructListTechniques);

test("DictReader reads Tr2UpscalingTechniqueInfo records in the default persisted-only mode", () =>
{
    const owner = new DictReader().CreateObject({ _type: "StructListTechniques", techniques: [ { technique: 2, supportedSettings: 7, framegeneration: true } ] });
    const [ info ] = owner.techniques;
    assert.deepEqual([ info.technique, info.supportedSettings, info.framegeneration ], [ 2, 7, true ]);
});