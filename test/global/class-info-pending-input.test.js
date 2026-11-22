import assert from "node:assert/strict";
import test from "node:test";
import { exposure as be } from "#be";
import { meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { EDITFLAGS, VARTYPE } from "../../src/global/consts/blue.js";
import { GraphMemberFlags } from "../../src/global/blueexposure/graphTypes.js";
import { getOwnClassName } from "../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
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
    const input = ClassInfo.getMetaData(metadata);
    assert.deepEqual([ Object.keys(input), Object.keys(input.members), input.members.speed ], [ [ "members" ], [ "speed" ], { role: "member" } ],
        "null deletes a member's fact and a class fact");
    assert.equal(Object.getPrototypeOf(input.members), null, "members by key with no prototype: __proto__ is a key like any other");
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
    // A field decorator keyed by context.metadata after the define. (meta.noop is parked and records nothing, so it has
    // nothing to refuse after the define: meta.js.)
    assert.throws(() => type.uint32(undefined, { kind: "field", name: "late", metadata, addInitializer() {} }), /added to PendingStage3 after it registered/);
});

test("there is no per-member exposure decorator: a row is a line of the bag", () =>
{
    for (const name of [ "mapAttribute", "mapAttribute__Index", "mapAttributeWithChooser", "mapProperty", "mapPropertyReadOnly",
        "mapPropertyPersisted", "mapProperty__Field", "mapPropertyReadOnly__Field", "mapPropertyPersisted__Field", "keyIndex", "chooser" ])
    {
        assert.equal(Object.hasOwn(be, name), false, "be." + name);
        assert.equal(Object.hasOwn(meta, name), false, "meta." + name);
    }
});

test("a JS-only helper base's declarations are never read: the build reports them (agent-rules rule 8)", () =>
{
    // Decorator syntax: the subclass's metadata chains to the helper's, and its define reads only its own.
    class Helper {}
    type.int32(undefined, { kind: "field", name: "helperField", metadata: ClassInfo.metadataOf(Helper), addInitializer() {} });
    class Defined extends Helper { helperField = 0; }
    const metadata = Object.create(ClassInfo.metadataOf(Helper));
    meta.define({ name: "PendingHelperDefined" })(Defined, { kind: "class", metadata });
    assert.throws(() => memberRows(Defined), /PendingHelperDefined: declarations of helperField on a JavaScript base with no define were never read/);

    // The class whose bag maps the member declares it, on itself.
    class Mapped {}
    class MappedDefined extends Mapped { helperField = 0; }
    meta.decorateField(MappedDefined, "helperField", type.int32);
    meta.define(MappedDefined, { name: "PendingHelperMapped", members: [ [ meta.ATTR, "helperField", meta.READ ] ] });
    const [ row ] = memberRows(MappedDefined);
    assert.equal(row.type, VARTYPE.LONG);
    assert.equal(carbonTypeOfEntry(row).kind, "int32");
});

test("a row on a key the class neither has nor inherits is refused, as a MAP_* line on a missing member does not compile", () =>
{
    class Missing {}
    assert.throws(() => be.define({ name: "PendingMissingRow", members: [ [ be.PROP_RO, "missing" ] ] })(Missing),
        /PendingMissingRow: exposure row "missing" names "missing", which the class does not have or inherit/);
});

test("a refused line leaves the class undefined, its input pending, and a corrected define may follow", () =>
{
    // The first line is accepted and the second refused: nothing of the define is left, as a MAP_* line C++ refuses
    // leaves no ClassInfo.
    class Refused { count = 0; values = [ 0, 0 ]; }
    meta.decorateField(Refused, "count", type.int32);
    meta.decorateField(Refused, "values", type.vec2);
    const lines = index => [ [ meta.ATTR, "count", meta.READ ], [ meta.ATTR_INDEX, "y", meta.READ, index, "values" ] ];
    assert.throws(() => meta.define(Refused, { name: "PendingRefused", members: lines(-1) }), /ATTR_INDEX requires the element index/);
    assert.equal(ClassInfo.getData(Refused), null, "no record by class");
    assert.equal(ClassInfo.getData("PendingRefused"), null, "no record by name");
    assert.equal(getRegisteredConstructor("PendingRefused"), null, "no registration");
    assert.equal(getOwnClassName(Refused), null, "no name stamped");
    assert.deepEqual(Object.keys(ClassInfo.getMetaData(ClassInfo.metadataOf(Refused)).members), [ "count", "values" ], "the input still pending");

    meta.define(Refused, { name: "PendingRefused", members: lines(1) });
    assert.equal(getRegisteredConstructor("PendingRefused"), Refused);
    assert.deepEqual(memberRows(Refused).map(row => [ row.name, row.type ]), [ [ "count", VARTYPE.LONG ], [ "y", VARTYPE.FLOAT ] ]);
});

test("an inherited member's facts come from a record the bag relates the class to, never from extends", () =>
{
    class Base
    {
        get live() { return this._live; }
        set live(value) { this._live = value; }
    }
    meta.decorateField(Base, "count", type.int32);
    meta.decorateField(Base, "live", type.float32);
    meta.define(Base, { name: "PendingRelatedBase", members: [ [ meta.ATTR, "count", meta.READ ], [ meta.ATTR, "live", meta.READWRITE ] ] });

    // The bag's inherit is Carbon's C++ base list, its first base included: the rows read the base's facts and role.
    class Related extends Base {}
    meta.define(Related, { name: "PendingRelated", inherit: [ Base ], members: [
        [ meta.ATTR, "count", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "live", meta.READWRITE | meta.PERSIST ]
    ] });
    const [ count, live ] = ClassInfo.getData(Related).memberTable;
    assert.deepEqual([ count.type, count.role ], [ VARTYPE.LONG, "member" ]);
    assert.deepEqual([ live.type, live.role ], [ VARTYPE.FLOAT, "property" ], "an inherited accessor's row keeps the base row's role");

    // The same rows with the base only along extends: an attribute whose member no related record holds is refused.
    class Unrelated extends Base {}
    assert.throws(() => meta.define(Unrelated, { name: "PendingUnrelated", members: [ [ meta.ATTR, "count", meta.READ ] ] }),
        /PendingUnrelated: exposure row "count" names "count", which the class does not have or inherit/);
    class UnrelatedAccessor extends Base {}
    assert.throws(() => meta.define(UnrelatedAccessor, { name: "PendingUnrelatedAccessor", members: [ [ meta.ATTR, "live", meta.READ ] ] }),
        /names "live", which the class does not have or inherit/);
});

test("a class naming itself before its define gets its own name as edge type and IID, never an ancestor's", () =>
{
    // A class name is defined only on its own class: the decorator, applied before the define names the class, keeps
    // the constructor, and the build names it.
    class Ancestor {}
    meta.define(Ancestor, { name: "PendingSelfAncestor" });
    class Node extends Ancestor { next = null; items = []; }
    meta.decorateField(Node, "next", type.object.ref(Node));
    meta.decorateField(Node, "items", type.object.ref.array(Node));
    meta.define(Node, { name: "PendingSelfNode", members: [ [ meta.ATTR, "next", meta.READWRITE ], [ meta.ATTR_INDEX, "first", meta.READ, 0, "items" ] ] });
    const [ next, first ] = ClassInfo.ready(ClassInfo.getData(Node)).memberTable;
    assert.deepEqual([ next.edgeType, next.iid ], [ [ "PendingSelfNode" ], "PendingSelfNode" ]);
    assert.equal(first.iid, "PendingSelfNode", "an element of a pointer array: its class's registered name");

    // With no registered ancestor, the same: not null.
    class Lone { next = null; }
    meta.decorateField(Lone, "next", type.object.ref(Lone));
    meta.define(Lone, { name: "PendingSelfLone", members: [ [ meta.ATTR, "next", meta.READWRITE ] ] });
    const [ lone ] = ClassInfo.ready(ClassInfo.getData(Lone)).memberTable;
    assert.deepEqual([ lone.edgeType, lone.iid ], [ [ "PendingSelfLone" ], "PendingSelfLone" ]);
});

test("a define refuses a key it does not read, where it reads it: a bag key, a class fact, a member fact", () =>
{
    class Bag {}
    assert.throws(() => meta.define(Bag, { name: "PendingUnknownBagKey", chainto: Object }), /PendingUnknownBagKey: "chainto" is not a define key/);
    assert.equal(ClassInfo.getData(Bag), null);

    class MemberFact {}
    ClassInfo.setMetaData(ClassInfo.metadataOf(MemberFact), { members: { value: { role: "member", enum: "Pending.Unknown" } } });
    assert.throws(() => meta.define(MemberFact, { name: "PendingUnknownMemberFact" }), /PendingUnknownMemberFact.value: "enum" is not a fact a define reads/);

    class ClassFact {}
    ClassInfo.setMetaData(ClassInfo.metadataOf(ClassFact), { sealed: true });
    assert.throws(() => meta.define(ClassFact, { name: "PendingUnknownClassFact" }), /PendingUnknownClassFact: "sealed" is not a fact a define reads/);
});

test("flags are bits: each decorator adds its own and clears none, in either order", () =>
{
    for (const decorators of [ [ type.int32.nullable, type.enum("Pending.FlagBits") ], [ type.enum("Pending.FlagBits"), type.int32.nullable ] ])
    {
        const metadata = {};
        for (const decorator of decorators) decorator(undefined, { kind: "field", name: "mode", metadata, addInitializer() {} });
        assert.equal(ClassInfo.getMetaData(metadata).members.mode.flags, GraphMemberFlags.NULLABLE | EDITFLAGS.ENUM);
    }
});

test("a define reads only the class's own interface table: a parent's, along extends, relates nothing", () =>
{
    // be.define gives its class an interface table; a meta.define with no interfaces and no chainTo has none.
    class Exposed { x = 0; }
    meta.decorateField(Exposed, "x", type.int32);
    be.define({ name: "PendingTableParent", members: [ [ be.ATTR, "x", be.READ ] ] })(Exposed);

    class Sub extends Exposed {}
    meta.define(Sub, { name: "PendingTableSub" });
    const sub = ClassInfo.getData(Sub);
    assert.deepEqual([ sub.interfaceTable, sub.parentClassInfo ], [ [], null ], "no interfaces and no chain of its parent's");

    class SubRow extends Exposed {}
    assert.throws(() => meta.define(SubRow, { name: "PendingTableSubRow", members: [ [ meta.ATTR, "x", meta.PERSIST ] ] }),
        /PendingTableSubRow: exposure row "x" names "x", which the class does not have or inherit/, "the parent's row is not related");
});
