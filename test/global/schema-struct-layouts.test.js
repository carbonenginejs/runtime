import assert from "node:assert/strict";
import test from "node:test";
import { meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

/** The layout a structure list of a record class reads: its holder row's structure (VarEntry.structure). */
function layoutOf(className)
{
    class Holder { items = []; }
    meta.decorateField(Holder, "items", type.structList(className));
    meta.define({ name: `${className}Holder`, members: [ [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ] ] })(Holder);
    return ClassInfo.exposeToBlue(Holder).memberTable[0].structure;
}

let serial = 0;
function register(fields, size)
{
    class Record {}
    const className = `StructGuard${++serial}`;
    for (const [name, decorators] of Object.entries(fields))
        meta.decorateField(Record, name, ...[].concat(decorators));
    if (size !== undefined) meta.struct.define({ size })(Record);
    meta.define(Record, { name: className });
    return { className, Record, rows: memberRows(Record) };
}

for (const [reason, fields, size, message] of [
    ["missing offset", { value: meta.struct.UINT32_1() }, 4, /offset/],
    ["negative offset", { value: meta.struct.UINT32_1(-4) }, 4, /offset/],
    ["fractional offset", { value: meta.struct.UINT32_1(.5) }, 4, /offset/],
    ["missing size", { value: meta.struct.UINT32_1(0) }, undefined, /size/],
    ["overlap", { first: meta.struct.FLOAT32_4(0), value: meta.struct.UINT32_1(12) }, 16, /overlapping/],
    ["out of size", { value: meta.struct.UINT32_1(4) }, 4, /outside size/],
    ["misaligned 32-bit", { value: meta.struct.UINT32_1(2) }, 8, /misaligned/],
    ["misaligned 16-bit", { value: meta.struct.USHORT_1(1) }, 4, /misaligned/],
    ["misaligned shared string", { value: meta.struct.SHAREDSTRING_1(4) }, 16, /misaligned/],
    ["incompatible meaning", { value: [meta.struct.INT32_1(0), type.color] }, 4, /incompatible/],
    ["repeated type", { value: [meta.struct.UINT32_1(0), type.uint32] }, 4, /repeated/],
    ["noninteger enum", { value: [meta.struct.FLOAT32_1(0), type.enum({ A: 0 })] }, 4, /integer struct/]
])
{
    test(`struct registration rejects ${reason} with class and member`, () =>
    {
        assert.throws(() => register(fields, size), error =>
            error instanceof TypeError && /StructGuard\d+\.value:/.test(error.message) && message.test(error.message));
    });
}

test("all donor storage names imply their schema types without redundant decorators", () =>
{
    const facts = [
        ["UINT32_1", "uint32", 4], ["FLOAT32_1", "float32", 4], ["FLOAT32_3", "vec3", 12],
        ["FLOAT32_4", "vec4", 16], ["INT32_1", "int32", 4], ["SHAREDSTRING_1", "string", 8],
        ["USHORT_1", "uint16", 2], ["UBYTE_1", "uint8", 1], ["BOOL8_1", "boolean", 1],
        ["SHORT_1", "int16", 2], ["BYTE_1", "int8", 1]
    ];
    assert.deepEqual(Object.keys(meta.struct).sort(), ["define", ...facts.map(([name]) => name)].sort());
    for (const [native, kind, size] of facts)
    {
        const info = register({ value: meta.struct[native](0) }, size);
        assert.equal(carbonTypeOfEntry(info.rows[0]).kind, kind);
        const layout = layoutOf(info.className);
        assert.equal(layout.fields[0].typeName, kind);
        assert.deepEqual(layout.boundaries, [size]);
    }
});

test("a structure list's layout fields hold Carbon's Be::BlueStructureDataType code and the schema type name", () =>
{
    // blueexposure/include/IBlueStructureList.h:49-110.
    const codes = [
        ["UINT32_1", "uint32", 4, 10], ["FLOAT32_1", "float32", 4, 4], ["FLOAT32_3", "vec3", 12, 68],
        ["FLOAT32_4", "vec4", 16, 100], ["INT32_1", "int32", 4, 2], ["SHAREDSTRING_1", "string", 8, 5],
        ["USHORT_1", "uint16", 2, 9], ["UBYTE_1", "uint8", 1, 8], ["BOOL8_1", "boolean", 1, 7],
        ["SHORT_1", "int16", 2, 1], ["BYTE_1", "int8", 1, 0]
    ];
    for (const [native, typeName, size, code] of codes)
    {
        const info = register({ value: meta.struct[native](0) }, size);
        // The layout a structure list's row reads (VarEntry.structure).
        class Holder { items = []; }
        meta.decorateField(Holder, "items", type.structList(info.className));
        meta.define({ name: `${info.className}Holder`, members: [ [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ] ] })(Holder);
        const [field] = ClassInfo.exposeToBlue(Holder).memberTable[0].structure.fields;
        assert.deepEqual([field.name, field.offset, field.dataType, field.typeName], ["value", 0, code, typeName], native);
    }
});

test("field reordering leaves native offsets unchanged and permits gaps", () =>
{
    const first = meta.struct.UINT32_1(0), last = meta.struct.SHAREDSTRING_1(16);
    const left = layoutOf(register({ first, last }, 32).className);
    const right = layoutOf(register({ last, first }, 32).className);
    const fields = layout => layout.fields.map(field => [ field.name, field.offset, field.dataType, field.typeName ]);
    assert.deepEqual(fields(left), fields(right));
    assert.deepEqual(left.boundaries, [4, 24]);
    assert.equal(left.size, 32);
});

test("quaternion, color and integer enum meanings refine compatible storage", () =>
{
    const info = register({
        rotation: [meta.struct.FLOAT32_4(0), type.quat],
        color: [meta.struct.FLOAT32_4(16), type.color],
        mode: [meta.struct.UINT32_1(32), type.enum({ A: 0 })]
    }, 36);
    assert.deepEqual(info.rows.map(row => carbonTypeOfEntry(row).kind), ["quat", "color", "uint32"]);
    assert.deepEqual(layoutOf(info.className).fields.map(field => field.typeName), ["quat", "color", "uint32"]);
});

test("stage-3 member metadata builds the layout before any instance is constructed", () =>
{
    class Record { constructor() { assert.fail("registration must not construct"); } }
    const metadata = {};
    meta.struct.UINT32_1(4)(undefined, { kind: "field", name: "value", metadata, addInitializer() {} });
    meta.struct.define({ size: 8 })(Record, { kind: "class", metadata });
    meta.define({ name: "Stage3StructRegistration" })(Record, { kind: "class", metadata });
    assert.deepEqual(layoutOf("Stage3StructRegistration").fields.map(field => [ field.name, field.offset, field.typeName ]),
        [ [ "value", 4, "uint32" ] ]);
});
