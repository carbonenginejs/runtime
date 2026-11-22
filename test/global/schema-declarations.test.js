import * as schemaExports from "../../src/blue/schema/index.js";
import assert from "node:assert/strict";
import test from "node:test";
import { exposure as be } from "#be";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
const { fieldRow, memberRows, propertyRows, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);

/** Rows' facts without their owners (the classes differ): name, storage, type, flags and origin. */
function withoutOwners(rows)
{
    return rows.map(row => ({ name: row.name, key: row.key, index: row.index, role: row.role, type: carbonTypeOfEntry(row),
        flags: row.flags, editFlags: row.editFlags, origin: row.origin }));
}

function applyStage3(metadata, name, kind, decorators)
{
    const context = { metadata, name, kind, addInitializer() {} };
    for (const decorator of decorators) decorator(undefined, context);
}

test("the public decorator surface has one namespace per vocabulary and preserves records", () =>
{
    assert.equal(meta, meta);
    for (const name of ["hideInherited", "note", "invalidates"]) assert.equal(Object.hasOwn(meta, name), false, "removed: meta." + name);
    assert.equal(Object.hasOwn(CjsSchema, "be"), false, "the legacy CjsSchema.be is gone: be comes from #be");
    for (const name of ["types", "edit", "impl", "carbon", "lifecycle", "jessica", "compose", "components"])
    {
        assert.equal(Object.hasOwn(schemaExports, name), false, "removed export: " + name);
        assert.equal(Object.hasOwn(CjsSchema, name), false, "removed class alias: " + name);
    }
    // Ruling 2026-10-15: meta (generic), type (vocabulary), be (Carbon's exposure, from #be).
    assert.equal(schemaExports.type, type);
    for (const name of ["blue", "type"]) assert.equal(Object.hasOwn(meta, name), false, "alias dropped: meta." + name);
    assert.equal(Object.hasOwn(schemaExports, "blue"), false, "be comes from #be; blue is the service");
    // The edit-flag and property decorators are retired: flags and properties are exposure rows (map*).
    for (const name of ["read", "write", "readwrite", "notify", "hidden", "persist", "rpersist", "persistOnly", "property"])
    {
        assert.equal(Object.hasOwn(meta, name), false, "removed generic decorator: meta." + name);
        assert.equal(Object.hasOwn(be, name), false, "removed Carbon decorator: be." + name);
    }
    for (const name of ["define", "interface", "inherit", "mapInterface", "exposureChainTo", "abstract", "contextual"])
        assert.equal(typeof be[name], "function", "Carbon declaration: " + name);
    for (const name of ["attribute", "method", "chainTo"])
        assert.equal(Object.hasOwn(be, name), false, "removed: be." + name + " (a bag row or field, or a @carbon tag)");
    for (const name of ["edit", "impl", "lifecycle", "jessica", "compose", "custom"])
        assert.equal(Object.hasOwn(meta, name), false, "removed meta alias: " + name);
    for (const name of ["none", "enum"])
        assert.equal(Object.hasOwn(be, name), false, "removed Blue alias: " + name);
    // Carbon's TRI_REGISTER_SETTING, as a bag (decorator-upgrade.md § 00, 2026-11-21).
    assert.equal(typeof be.setting, "function", "Carbon setting: be.setting");
    for (const name of ["define", "hideInherited"])
        assert.equal(Object.hasOwn(type, name), false, "class declaration is flat: " + name);
    // The target class-origin vocabulary coexists with the legacy Blue stamps.
    for (const name of ["interface", "inherit", "notUsed"]) assert.equal(typeof meta[name], "function");
    // Status-only markers are JSDoc tags (decorator-upgrade.md § 00, 2026-10-30).
    for (const name of ["implemented", "adapted", "notImplemented", "notSupported", "renamed", "cjs"]) assert.equal(Object.hasOwn(meta, name), false, "tag, not decorator: " + name);
    assert.equal(Object.hasOwn(meta, "ours"), false);
    // Amendment 2026-10-17: the stored-member declaration is `attribute` (MAP_ATTRIBUTE).
    assert.equal(typeof meta.mapAttribute, "function");
    assert.equal(Object.hasOwn(meta, "member"), false, "removed: meta.member");
    class Types {}
    meta.decorateField(Types, "text", type.wstring);
    meta.decorateField(Types, "peer", type.object.weak("DeclarationTypes"));
    meta.define(Types, { name: "DeclarationTypes" });
    assert.deepEqual(memberRows(Types).map(entry => carbonTypeOfEntry(entry)),
        [ { kind: "wstring" }, { kind: "rootWeak", className: "DeclarationTypes" } ]);
});

test("Stage-3 and explicit declarations produce the same separate stored and live records before construction", () =>
{
    let constructions = 0;
    const metadata = {};
    class Decorated
    {
        constructor() { constructions++; }
        get boosters() { throw new Error("registration evaluated a getter"); }
        set boosters(value) {}
    }
    // The rows are lines of the bag; the members' decorators declare their types.
    applyStage3(metadata, "_boosters", "field", [ type.rootRef("Booster") ]);
    applyStage3(metadata, "boosters", "getter", [ type.rootRef("Booster"), meta.noop ]);
    meta.define({ name: "DeclarationDecorated", members: [ [ be.ATTR, "boosters", be.PERSISTONLY, "_boosters" ], [ be.PROP, "boosters" ] ] })(Decorated, { kind: "class", metadata });

    class Explicit
    {
        get boosters() { throw new Error("registration evaluated a getter"); }
        set boosters(value) {}
    }
    meta.decorateField(Explicit, "_boosters", type.rootRef("Booster"));
    meta.decorateField(Explicit, "boosters", type.rootRef("Booster"), meta.noop);
    meta.define(Explicit, {
        name: "DeclarationExplicit",
        members: [
            [ be.ATTR, "boosters", be.PERSISTONLY, "_boosters" ],
            [ be.PROP, "boosters" ]
        ]
    });
    assert.equal(constructions, 0);
    assert.deepEqual(withoutOwners(memberRows(Decorated)), withoutOwners(memberRows(Explicit)));
    assert.deepEqual(withoutOwners(propertyRows(Decorated)), withoutOwners(propertyRows(Explicit)));
    assert.equal(((memberRows(Decorated)[0].flags & EDITFLAGS.READ) !== 0), false);
    assert.equal(((propertyRows(Decorated)[0].flags & EDITFLAGS.PERSIST) !== 0), false);
    assert.equal(propertyRows(Decorated)[0].flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE, "MAP_PROPERTY is READWRITE");
    assert.equal(propertyRows(Decorated)[0].getProperty, Object.getOwnPropertyDescriptor(Decorated.prototype, "boosters").get);
    assert.equal(memberRows(Decorated)[0].key, "_boosters");
    assert.equal(propertyRows(Decorated)[0].key, "boosters");
    assert.deepEqual(rowsOf(Decorated).map(entry => entry.key), [ "_boosters", "boosters" ]);
    assert.equal(memberRows(Decorated)[0].owner.ctor, Decorated);
});

test("an ATTR row names a member as ours, and an ATTR_INDEX row and be.mapAttribute__Index take only a valid element index", () =>
{
    class Ours {}
    meta.decorateField(Ours, "_ratio", type.float32);
    meta.define(Ours, {
        name: "DeclarationAttributeOurs",
        members: [ [ meta.ATTR, "ratio", meta.NONE, "_ratio" ] ]
    });
    class Carbon {}
    meta.decorateField(Carbon, "dampingRatio", type.float32);
    meta.define(Carbon, {
        name: "DeclarationAttributeCarbon",
        members: [ [ be.ATTR, "m_dampingRatio", be.NONE, "dampingRatio" ] ]
    });
    const [ ours ] = memberRows(Ours);
    const [ carbon ] = memberRows(Carbon);
    assert.deepEqual({ name: ours.name, key: ours.key }, { name: "ratio", key: "_ratio" });
    assert.equal(ours.origin, ClassInfo.Origin.BLUE_IMPOSTER);
    assert.deepEqual({ name: carbon.name, key: carbon.key }, { name: "m_dampingRatio", key: "dampingRatio" });
    assert.equal(carbon.origin, ClassInfo.Origin.BLUE);
    assert.throws(() => be.mapAttribute__Index(be.NONE, "x", -1), /element index/u);
});

test("imperative metadata and explicit fields infer accessors without evaluating or replacing them", () =>
{
    let reads = 0;
    class Accessors
    {
        get value() { reads++; return 42; }
        set value(value) {}
    }
    const before = Object.getOwnPropertyDescriptor(Accessors.prototype, "value");
    meta.decorateField(Accessors, "value", meta.noop, type.float32);
    meta.define(Accessors, { name: "DeclarationAccessors", members: [ [ be.PROP, "value" ] ] });
    assert.equal(reads, 0);
    assert.deepEqual(Object.getOwnPropertyDescriptor(Accessors.prototype, "value"), before);
    assert.equal(memberRows(Accessors).length, 0);

    const metadata = {};
    class AutoAccessor {}
    applyStage3(metadata, "value", "accessor", [ meta.noop ]);
    meta.define({ name: "DeclarationAutoAccessor" })(AutoAccessor, { kind: "class", metadata });
    assert.equal(propertyRows(AutoAccessor)[0].role, "property");
});

test("indexed declarations retain every route including index zero and reject exact duplicates", () =>
{
    class Indexed {}
    meta.decorateField(Indexed, "values", type.vec2);
    meta.define(Indexed, {
        name: "DeclarationIndexed",
        members: [
            [ be.ATTR_INDEX, "x", be.NONE, 0, "values" ],
            [ be.ATTR_INDEX, "y", be.NONE, 1, "values" ]
        ]
    });
    assert.deepEqual(memberRows(Indexed).map(({ name, key, index }) => ({ name, key, index })),
        [ { name: "x", key: "values", index: 0 }, { name: "y", key: "values", index: 1 } ]);
    assert.equal(rowsOf(Indexed).some(row => row.key === "values" && row.index === -1), false, "canonical inputs do not fabricate a lossy compatibility field");
    class Duplicate {}
    meta.decorateField(Duplicate, "values", type.vec2);
    assert.throws(() => meta.define(Duplicate, {
        name: "DeclarationDuplicate",
        members: [ [ be.ATTR_INDEX, "x", be.NONE, 0, "values" ], [ be.ATTR_INDEX, "x", be.NONE, 0, "values" ] ]
    }), /duplicate member/u);
    assert.throws(() => be.mapAttribute__Index(be.NONE, "x", 0.5), /element index/u);
    class IndexedDecorator {}
    meta.decorateField(IndexedDecorator, "values", type.vec2);
    meta.define(IndexedDecorator, {
        name: "DeclarationIndexedDecorator",
        members: [ [ be.ATTR_INDEX, "x", be.NONE, 0, "values" ] ]
    });
    assert.equal(memberRows(IndexedDecorator)[0].index, 0);
});

test("explicit field declarations do not inherit a shadowed getter's live-property role", () =>
{
    let reads = 0;
    class Base { get value() { reads++; throw new Error("getter read"); } }
    meta.decorateField(Base, "value", type.int32);
    meta.define(Base, { name: "DeclarationShadowBase", members: [ [ be.PROP_RO, "value" ] ] });
    class Explicit extends Base { value = 2; }
    meta.decorateField(Explicit, "value", type.int32);
    meta.define(Explicit, { name: "DeclarationShadowExplicit", members: [ [ be.ATTR, "value", be.PERSIST ] ] });
    class Decorated extends Base { value = 2; }
    const metadata = {};
    applyStage3(metadata, "value", "field", [ type.int32 ]);
    meta.define({ name: "DeclarationShadowDecorated", members: [ [ be.ATTR, "value", be.PERSIST ] ] })(Decorated, { kind: "class", metadata });
    assert.deepEqual(withoutOwners(memberRows(Explicit)), withoutOwners(memberRows(Decorated)));
    assert.equal(memberRows(Explicit)[0].role, "member");
    // The live property is Base's row; Explicit's value is its own member and has no chain to Base.
    assert.equal(propertyRows(Base)[0].owner.ctor, Base);
    assert.equal(propertyRows(Explicit).length, 0);
    assert.equal(reads, 0);
});

test("canonical metadata cannot overwrite structural identity supplied by its declaration", () =>
{
    class WrongOwner {}
    class InvalidOwner {}
    assert.throws(() => meta.define(InvalidOwner, {
        name: "DeclarationInvalidOwner",
        members: [ { name: "value", key: "_value", declaringClass: WrongOwner } ]
    }), /reserved declaration identity/u);
    class InvalidKey {}
    assert.throws(() => meta.define(InvalidKey, {
        name: "DeclarationInvalidKey",
        properties: { value: { key: "other" } }
    }), /reserved declaration identity/u);
});

test("registration fixes canonical occurrences without admitting later field changes", () =>
{
    class OpenBase {}
    meta.decorateField(OpenBase, "first", type.uint32);
    class Registered extends OpenBase {}
    meta.decorateField(Registered, "own", type.uint32);
    meta.define(Registered, { name: "DeclarationRegistered" });
    // Each export is built from the sealed tables (graph plan step 5d C12b deleted the export memo).
    assert.throws(() => meta.decorateField(Registered, "late", type.uint32), /after it registered/u);
    meta.decorateField(OpenBase, "later", type.uint32);
        assert.deepEqual(memberRows(Registered).map(entry => entry.name), [ "own", "first" ], "an unregistered ancestor cannot retroactively alter a registered table");
    assert.deepEqual(rowsOf(Registered).map(entry => entry.name), [ "own", "first" ]);
});


for (const kind of [ "list", "array" ])
{
    test(kind + " decorators reject inline native structure layouts", () =>
    {
        assert.throws(() => type[kind]({ kind: "rawStruct", className: "SyntheticPair" }, { structure: {} }),
            /Inline structure layouts are removed/);
    });

    test(kind + " keeps its original descriptor when no structure is supplied", () =>
    {
        const itemType = { kind: "rootRef", className: "SyntheticChild" };
        class Legacy {}
        meta.decorateField(Legacy, "singleArgument", type[kind](itemType));
        meta.decorateField(Legacy, "emptyOptions", type[kind](itemType, {}));
        meta.decorateField(Legacy, "nonLayoutOptions", type[kind](itemType, { kind: "map", itemType: "Replacement", unsupported: true }));
        meta.define(Legacy, { name: "DeclarationStructuredLegacy" + kind });
        for (const member of memberRows(Legacy))
        {
            // A list row names its item class; an array row describes its item.
            assert.deepEqual(carbonTypeOfEntry(member), { kind, itemType: kind === "list" ? itemType.className : itemType });
            assert.equal(Object.hasOwn(carbonTypeOfEntry(member), "structure"), false);
        }
    });
}
