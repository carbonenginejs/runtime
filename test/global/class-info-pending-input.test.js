import assert from "node:assert/strict";
import test from "node:test";
import { exposure as be } from "#be";
import { meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { VARTYPE } from "../../src/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

// A class's pending input (ClassInfo.setMetaData): what its decorators declare before its define reads it, on the
// class's own decorator metadata object.

test("a value replaces, null deletes, and nothing merges", () =>
{
    const metadata = {};
    ClassInfo.setMetaData(metadata, { members: { speed: { role: "member", ui: { group: "a" } } }, structureSize: 4 });
    ClassInfo.setMetaData(metadata, { members: { speed: { ui: { label: "Speed" } } } });
    assert.deepEqual(ClassInfo.getMetaData(metadata).members.speed, { role: "member", ui: { label: "Speed" } }, "the second ui replaces the first");

    ClassInfo.setMetaData(metadata, { members: { speed: { ui: null } }, structureSize: null });
    assert.deepEqual(ClassInfo.getMetaData(metadata), { members: { speed: { role: "member" } } }, "null deletes a member's fact and a class fact");
});

test("the input is the class's own: a subclass's metadata does not see its parent's", () =>
{
    const parent = {};
    ClassInfo.setMetaData(parent, { members: { a: { role: "member" } } });
    const child = Object.create(parent);
    assert.equal(ClassInfo.getMetaData(child), null);
    ClassInfo.setMetaData(child, { members: { b: { role: "member" } } });
    assert.deepEqual(Object.keys(ClassInfo.getMetaData(child).members), [ "b" ]);
    assert.deepEqual(Object.keys(ClassInfo.getMetaData(parent).members), [ "a" ]);

    // A class written without decorator syntax gets its own metadata object, made once.
    class Plain {}
    class PlainChild extends Plain {}
    assert.equal(ClassInfo.metadataOf(Plain), ClassInfo.metadataOf(Plain));
    assert.notEqual(ClassInfo.metadataOf(PlainChild), ClassInfo.metadataOf(Plain));
});

test("facts given in either order give the same member", () =>
{
    const first = {}, second = {};
    for (const [ metadata, decorators ] of [ [ first, [ type.float32, meta.ui({ group: "g" }) ] ], [ second, [ meta.ui({ group: "g" }), type.float32 ] ] ])
        for (const decorator of decorators) decorator(undefined, { kind: "field", name: "value", metadata, addInitializer() {} });
    assert.deepEqual(ClassInfo.getMetaData(first).members.value, ClassInfo.getMetaData(second).members.value);
});

test("after the define reads the input, a declaration is refused, keyed by the class or by context.metadata", () =>
{
    class Functional {}
    meta.decorateField(Functional, "value", type.float32);
    meta.define({ name: "PendingFunctional", members: [ [ meta.ATTR, "value", meta.READWRITE ] ] })(Functional);
    assert.throws(() => meta.decorateField(Functional, "late", type.uint32), /added to PendingFunctional after it registered/);
    assert.throws(() => meta.struct.define({ size: 4 })(Functional), /added to PendingFunctional after it registered/);

    class Stage3 {}
    const metadata = {};
    type.float32(undefined, { kind: "field", name: "value", metadata, addInitializer() {} });
    const context = { kind: "class", metadata };
    meta.define({ name: "PendingStage3" })(Stage3, context);
    // A class marker written above the define applies after it.
    assert.throws(() => be.abstract(Stage3, context), /added to PendingStage3 after it registered/);
    assert.throws(() => meta.noop(Stage3, context), /added to PendingStage3 after it registered/);
});

test("a per-member exposure row in decorator syntax is refused: the row is a line of the bag", () =>
{
    const context = { kind: "field", name: "x", metadata: {}, addInitializer() {} };
    assert.throws(() => be.mapAttribute(be.READ)(undefined, context), /"x": a per-member exposure row is a line of the class's bag/);
    assert.throws(() => meta.mapAttribute(meta.PERSIST)(undefined, context), /a per-member exposure row/);
});

test("a subclass's bag row on a decorator-syntax helper base's typed field takes the base's type", () =>
{
    // Listed difference of classinfo commit 1 (review-5e-c1 item 3): the row was its own declaration, VARTYPE 0, and is
    // now the helper's member, as the functional form always was. Temporary: the ancestor read goes in commit 4.
    class Helper {}
    type.int32(undefined, { kind: "field", name: "helperField", metadata: ClassInfo.metadataOf(Helper), addInitializer() {} });
    class Defined extends Helper { helperField = 0; }
    const metadata = Object.create(ClassInfo.metadataOf(Helper));
    meta.define({ name: "PendingHelperDefined", members: [ [ meta.ATTR, "helperField", meta.READ ] ] })(Defined, { kind: "class", metadata });
    const [ row ] = memberRows(Defined);
    assert.equal(row.type, VARTYPE.LONG);
    assert.equal(carbonTypeOfEntry(row).kind, "int32");
});
