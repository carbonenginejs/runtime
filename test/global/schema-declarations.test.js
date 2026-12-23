import * as schemaExports from "../../src/blue/exposure/index.js";
import assert from "node:assert/strict";
import test from "node:test";
import { exposure as be } from "#be";
import { meta, type } from "../../src/blue/exposure/index.js";
import { ClassInfo } from "../../src/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../src/blue/exposure/VarEntry.js";
import { classRows, rowTypeFacts } from "../support/classRows.js";
import { EDITFLAGS } from "../../src/blue/exposure/consts/index.js";
const { fieldRow, memberRows, propertyRows, rowsOf } = classRows(ClassInfo);

/** Rows' facts without their owners (the classes differ): name, storage, type, flags and origin. */
function withoutOwners(rows)
{
    return rows.map(row => ({ name: row.name, key: row.key, index: row.index, role: row.role, type: rowTypeFacts(row),
        editFlags: row.editFlags, origin: row.origin }));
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
    for (const name of ["types", "edit", "impl", "carbon", "lifecycle", "jessica", "compose", "components", "CjsSchema", "schema"])
        assert.equal(Object.hasOwn(schemaExports, name), false, "removed export: " + name);
    assert.equal(schemaExports.be, be, "#schema's be is #be's");
    // meta (generic), type (vocabulary), be (Carbon's exposure, from #be).
    assert.equal(schemaExports.type, type);
    for (const name of ["blue", "type"]) assert.equal(Object.hasOwn(meta, name), false, "alias dropped: meta." + name);
    assert.equal(Object.hasOwn(schemaExports, "blue"), false, "be comes from #be; blue is the service");
    // The edit-flag and property decorators are retired: flags and properties are exposure rows (map*).
    for (const name of ["read", "write", "readwrite", "notify", "hidden", "persist", "rpersist", "persistOnly", "property"])
    {
        assert.equal(Object.hasOwn(meta, name), false, "removed generic decorator: meta." + name);
        assert.equal(Object.hasOwn(be, name), false, "removed Carbon decorator: be." + name);
    }
    for (const name of ["define", "interface", "abstract", "contextual"])
        assert.equal(typeof be[name], "function", "Carbon declaration: " + name);
    for (const name of ["attribute", "method", "chainTo"])
        assert.equal(Object.hasOwn(be, name), false, "removed: be." + name + " (a bag row or field, or a @carbon tag)");
    // A class's bases, interfaces and chain are its bag's inherit, interfaces and chainTo.
    for (const name of ["inherit", "mapInterface", "exposureChainTo"])
    {
        assert.equal(Object.hasOwn(be, name), false, "removed: be." + name + " (the bag's relations)");
        assert.equal(Object.hasOwn(meta, name), false, "removed: meta." + name + " (the bag's relations)");
    }
    for (const name of ["edit", "impl", "lifecycle", "jessica", "compose", "custom"])
        assert.equal(Object.hasOwn(meta, name), false, "removed meta alias: " + name);
    for (const name of ["none", "enum"])
        assert.equal(Object.hasOwn(be, name), false, "removed Blue alias: " + name);
    // Carbon's TRI_REGISTER_SETTING, as a bag.
    assert.equal(typeof be.setting, "function", "Carbon setting: be.setting");
    for (const name of ["define", "hideInherited"])
        assert.equal(Object.hasOwn(type, name), false, "class declaration is flat: " + name);
    // The target class-origin vocabulary coexists with the legacy Blue stamps.
    for (const name of ["interface", "notUsed"]) assert.equal(typeof meta[name], "function");
    // Status-only markers are JSDoc tags.
    for (const name of ["implemented", "adapted", "notImplemented", "notSupported", "renamed", "cjs"]) assert.equal(Object.hasOwn(meta, name), false, "tag, not decorator: " + name);
    assert.equal(Object.hasOwn(meta, "ours"), false);
    // A row is a line of the bag: no per-member row decorator.
    assert.equal(Object.hasOwn(meta, "mapAttribute"), false, "removed: meta.mapAttribute");
    assert.equal(Object.hasOwn(meta, "member"), false, "removed: meta.member");
    class Types {}
    meta.decorateField(Types, "text", type.wstring);
    meta.decorateField(Types, "shared", type.sharedString);
    meta.decorateField(Types, "sharedWide", type.sharedStringW);
    meta.decorateField(Types, "peer", type.object.weak("DeclarationTypes"));
    meta.define(Types, { name: "DeclarationTypes" });
    assert.deepEqual(memberRows(Types).map(entry => [ VarEntry.typeNameOf(entry), entry.edgeType ]),
        [ [ "wstring", [] ], [ "sharedString", [] ], [ "sharedStringW", [] ], [ "rootWeak", [ "DeclarationTypes" ] ] ]);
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
    assert.equal(((memberRows(Decorated)[0].editFlags & EDITFLAGS.READ) !== 0), false);
    assert.equal(((propertyRows(Decorated)[0].editFlags & EDITFLAGS.PERSIST) !== 0), false);
    assert.equal(propertyRows(Decorated)[0].editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE, "MAP_PROPERTY is READWRITE");
    assert.equal(propertyRows(Decorated)[0].getProperty, Object.getOwnPropertyDescriptor(Decorated.prototype, "boosters").get);
    assert.equal(memberRows(Decorated)[0].key, "_boosters");
    assert.equal(propertyRows(Decorated)[0].key, "boosters");
    assert.deepEqual(rowsOf(Decorated).map(entry => entry.key), [ "_boosters", "boosters" ]);
    assert.equal(memberRows(Decorated)[0].owner.ctor, Decorated);
});

test("an ATTR row names a member as ours, and an ATTR_INDEX row takes only a valid element index", () =>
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
    class Negative {}
    meta.decorateField(Negative, "values", type.vec2);
    assert.throws(() => meta.define(Negative, { name: "DeclarationAttributeNegative", members: [ [ be.ATTR_INDEX, "x", be.NONE, -1, "values" ] ] }), /element index/u);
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

    // An auto-accessor's decorator declares a property (meta.noop records nothing, so a type stands in).
    const metadata = {};
    applyStage3(metadata, "value", "accessor", [ type.float32 ]);
    assert.equal(ClassInfo.getMetaData(metadata).members.value.role, "property");
});

test("indexed rows retain every route including index zero, and two equal lines are two rows, as in Carbon's table", () =>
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
    meta.define(Duplicate, {
        name: "DeclarationDuplicate",
        members: [ [ be.ATTR_INDEX, "x", be.NONE, 0, "values" ], [ be.ATTR_INDEX, "x", be.NONE, 0, "values" ] ]
    });
    assert.equal(ClassInfo.getData(Duplicate).memberTable.length, 2, "each MAP_ATTRIBUTE line is a row");
    class Fraction {}
    meta.decorateField(Fraction, "values", type.vec2);
    assert.throws(() => meta.define(Fraction, { name: "DeclarationFraction", members: [ [ be.ATTR_INDEX, "x", be.NONE, 0.5, "values" ] ] }), /element index/u);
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

test("the definition tables are retired: a define takes a bag of lines", () =>
{
    class Declarations {}
    assert.throws(() => meta.define(Declarations, {
        name: "DeclarationTableMembers",
        members: [ { name: "value", key: "_value" } ]
    }), /A define takes a bag/u);
    for (const key of [ "fields", "properties", "methods" ])
    {
        class Table {}
        assert.throws(() => meta.define(Table, { name: "DeclarationTable" + key, [key]: {} }), new RegExp(`the define table "${key}" is retired`, "u"));
    }
});

test("registration fixes a class's own declarations, and an undefined base's are never read", () =>
{
    class OpenBase {}
    class Registered extends OpenBase {}
    meta.decorateField(Registered, "own", type.uint32);
    meta.define(Registered, { name: "DeclarationRegistered" });
    assert.throws(() => meta.decorateField(Registered, "late", type.uint32), /after it registered/u);
    assert.deepEqual(rowsOf(Registered).map(entry => entry.name), [ "own" ]);

    class HeldBase {}
    meta.decorateField(HeldBase, "first", type.uint32);
    class HeldRegistered extends HeldBase {}
    meta.define(HeldRegistered, { name: "DeclarationHeldRegistered" });
    assert.throws(() => rowsOf(HeldRegistered), /declarations of first on a JavaScript base with no define were never read/u);
});


// A list's second argument is its listOps, so only array still has an options bag to refuse a layout in.
test("array decorators reject inline native structure layouts", () =>
{
    assert.throws(() => type.array({ kind: "rawStruct", className: "SyntheticPair" }, { structure: {} }),
        /Inline structure layouts are removed/);
});

for (const kind of [ "list", "array" ])
{
    test(kind + " keeps its declared item row when no structure is supplied", () =>
    {
        const itemType = { kind: "rootRef", className: "SyntheticChild" };
        class Legacy {}
        meta.decorateField(Legacy, "singleArgument", type[kind](itemType));
        meta.decorateField(Legacy, "emptyOptions", type[kind](itemType, {}));
        meta.decorateField(Legacy, "nonLayoutOptions", type[kind](itemType, { kind: "map", itemType: "Replacement", unsupported: true }));
        meta.define(Legacy, { name: "DeclarationStructuredLegacy" + kind });
        for (const member of memberRows(Legacy))
        {
            // Both declarations retain the class and reference policy on their rows.
            assert.equal(member.collection, kind);
            assert.deepEqual(member.edgeType, [ itemType.className ]);
            assert.equal(member.edgeKind, "ref");
            if (kind === "array") { assert.equal(VarEntry.typeNameOf(member.item), "rootRef"); assert.deepEqual(member.item.edgeType, [ itemType.className ]); }
            assert.equal(member.structClass, null);
        }
    });
}
