import assert from "node:assert/strict";
import test from "node:test";
import * as Blue from "../../npm/dist/blue/index.js";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { Fixture, i32, concat, u16, floats } from "../support/blackFixture.js";
import { parse } from "yaml";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";

class WriterFamilyWire extends Blue.IRoot
{
    stored = 0;
}
meta.decorateField(WriterFamilyWire, "stored", type.int32);
be.define({ name: "WriterFamilyWire", inherit: [ Blue.IRoot ], members: [
    [ be.ATTR, "wireValue", be.PERSIST, "stored" ]
] })(WriterFamilyWire);

test("writer family is registered under its actual public identities", () =>
{
    for (const name of [ "IRootWriter", "BlackWriter", "YamlWriter", "GraphWriter" ])
    {
        assert.equal(getRegisteredConstructor(name), Blue[name]);
    }
});

test("the native dictionary interface is exported and registered", () =>
{
    assert.equal(typeof Blue.IBlueDict, "function");
    assert.equal(getRegisteredConstructor("IBlueDict"), Blue.IBlueDict);
    for (const name of [ "GetLength", "Subscript", "AssignSubscript", "GetKey" ])
    {
        assert.equal(typeof Blue.IBlueDict.prototype[name], "function");
    }
});

test("Red and Black write the exposed name while reading JavaScript storage", () =>
{
    const source = new WriterFamilyWire();
    source.stored = 12;
    assert.equal(new Blue.YamlWriter().WriteObjectToString(source), "type: WriterFamilyWire\nwireValue: 12\n");
    const stream = new Blue.MemStream();
    new Blue.BlackWriter().WriteObjectToStream(source, stream);
    const fixture = new Fixture();
    fixture.S("WriterFamilyWire");
    fixture.S("wireValue");
    const expected = fixture.Finish(fixture.Object(1, "WriterFamilyWire", [ [ "wireValue", i32(12) ] ]));
    const bytes = stream.LockData();
    assert.deepEqual(bytes.subarray(0, stream.GetSize()), expected);
    stream.UnlockData();
});

test("Black writer returns the selected successful result", () =>
{
    assert.equal(new Blue.BlackWriter().WriteObjectToStream(new WriterFamilyWire(), new Blue.MemStream()), null);
});

test("writers construct comparison defaults for each document, not one shared cached object", () =>
{
    let created = 0;
    class WriterFamilyDefaults extends Blue.IRoot
    {
        value = 0;
        constructor()
        {
            super();
            created++;
        }
    }
    meta.decorateField(WriterFamilyDefaults, "value", type.int32);
    be.define({ name: "WriterFamilyDefaults", inherit: [ Blue.IRoot ], members: [
        [ be.ATTR, "value", be.PERSIST ]
    ] })(WriterFamilyDefaults);
    const source = new WriterFamilyDefaults();
    source.value = 3;
    const initial = created;
    const writer = new Blue.YamlWriter();
    writer.WriteObjectToString(source);
    writer.WriteObjectToString(source);
    assert.equal(created - initial, 2);
});

test("Graph text writer has no obsolete values-bag WriteObject API", () =>
{
    const writer = new Blue.GraphWriter();
    const source = new WriterFamilyWire();
    source.stored = 12;
    assert.deepEqual(JSON.parse(writer.WriteObjectToString(source)), { _type: "WriterFamilyWire", wireValue: 12 });
    assert.equal("WriteObject" in writer, false);
});

function blackBytes(writer, source)
{
    const stream = new Blue.MemStream();
    assert.equal(writer.WriteObjectToStream(source, stream), null);
    const bytes = stream.LockData().slice(0, stream.GetSize());
    stream.UnlockData();
    return bytes;
}

class WriterFamilyLinks extends Blue.IRoot
{
    first = null;
    second = null;
    empty = null;
}
for (const key of ["first", "second", "empty"])
{
    meta.decorateField(WriterFamilyLinks, key, type.object.ref("IRoot"));
}
be.define({ name: "WriterFamilyLinks", inherit: [Blue.IRoot], members: [
    [be.ATTR, "first", be.PERSIST], [be.ATTR, "second", be.PERSIST], [be.ATTR, "empty", be.PERSIST]
] })(WriterFamilyLinks);

test("Black preserves shared references, null and per-document reference state in exact bytes", () =>
{
    const source = new WriterFamilyLinks();
    source.first = source.second = new WriterFamilyWire();
    source.first.stored = 12;
    const writer = new Blue.BlackWriter();
    writer.skipDefaults = false;
    const f = new Fixture();
    for (const name of ["WriterFamilyLinks", "first", "WriterFamilyWire", "wireValue", "second", "empty"])
    {
        f.S(name);
    }
    const expected = f.Finish(f.Object(1, "WriterFamilyLinks", [
        ["first", f.Object(2, "WriterFamilyWire", [["wireValue", i32(12)]])],
        ["second", f.Object(2)], ["empty", f.Object(0)]
    ]));
    assert.deepEqual(blackBytes(writer, source), expected);
    assert.deepEqual(blackBytes(writer, source), expected);
});

test("Red and Graph reference formats retain aliases and cycles without renaming wire members", () =>
{
    const source = new WriterFamilyLinks();
    source.first = source.second = source;
    const red = new Blue.YamlWriter();
    red.skipDefaults = false;
    const decoded = parse(red.WriteObjectToString(source));
    assert.equal(decoded.type, "WriterFamilyLinks");
    assert.equal(decoded.first, decoded);
    assert.equal(decoded.second, decoded);
    assert.equal(decoded.empty, null);
    const graph = new Blue.GraphWriter();
    graph.skipDefaults = false;
    assert.deepEqual(JSON.parse(graph.WriteObjectToString(source)), {
        _type: "WriterFamilyLinks", _id: "ID0", first: {_ref: "ID0"}, second: {_ref: "ID0"}, empty: null
    });
});

class WriterFamilyBinaryOutput extends Blue.ICustomPersist
{
    bytes = new Uint8Array();
    released = [];
    GetWriteBufferAndSize()
    {
        return this.bytes;
    }
    ReleaseWriteBuffer(buffer)
    {
        this.released.push(buffer);
    }
}
meta.decorateField(WriterFamilyBinaryOutput, "bytes", type.uint8Array);
be.define({ name: "WriterFamilyBinaryOutput", inherit: [Blue.ICustomPersist], interfaces: [Blue.ICustomPersist],
    members: [[be.ATTR_BINARY, "bytes"]] })(WriterFamilyBinaryOutput);

test("text writers preserve zero-byte omission, one-byte refusal and exact nonempty release identity", () =>
{
    for (const Writer of [Blue.YamlWriter, Blue.GraphWriter])
    {
        for (const size of [0, 1, 2, 3])
        {
            const owner = new WriterFamilyBinaryOutput();
            owner.bytes = Uint8Array.from([77, 97, 110].slice(0, size));
            const writer = new Writer();
            if (size === 1)
            {
                assert.throws(() => writer.WriteObjectToString(owner), /one-byte binary block/);
            }
            else
            {
                const text = writer.WriteObjectToString(owner);
                const value = Writer === Blue.YamlWriter ? parse(text) : JSON.parse(text);
                assert.equal(value.bytes, size === 0 ? undefined : size === 2 ? "TWE=" : "TWFu");
            }
            assert.deepEqual(owner.released, size === 0 ? [] : [owner.bytes]);
        }
    }
});

test("Black writes binary size and bytes and releases even an empty custom buffer", () =>
{
    for (const size of [0, 1, 2, 3])
    {
        const owner = new WriterFamilyBinaryOutput();
        owner.bytes = Uint8Array.from([77, 97, 110].slice(0, size));
        const f = new Fixture();
        const expected = f.Finish(f.Object(1, "WriterFamilyBinaryOutput", [["bytes", concat([i32(size), owner.bytes])]]));
        assert.deepEqual(blackBytes(new Blue.BlackWriter(), owner), expected);
        assert.deepEqual(owner.released, [owner.bytes]);
    }
});

class WriterFamilyRecord
{
    label = "";
    value = new Float32Array(4);
}
meta.decorateField(WriterFamilyRecord, "label", meta.struct.SHAREDSTRING_1(0));
meta.decorateField(WriterFamilyRecord, "value", meta.struct.FLOAT32_4(8));
meta.struct.define({size: 24})(WriterFamilyRecord);
be.define({name: "WriterFamilyRecord", members: [[be.ATTR, "label", be.PERSIST], [be.ATTR, "value", be.PERSIST]]})(WriterFamilyRecord);
class WriterFamilyRecords extends Blue.IRoot
{
    records = new BlueStructureList(WriterFamilyRecord);
}
meta.decorateField(WriterFamilyRecords, "records", type.structList("WriterFamilyRecord"));
be.define({name: "WriterFamilyRecords", inherit: [Blue.IRoot], members: [[be.ATTR, "records", be.PERSIST]]})(WriterFamilyRecords);

test("Black packs structure bytes and patches shared strings at their native offsets", () =>
{
    const source = new WriterFamilyRecords();
    source.records.Append(Object.assign(new WriterFamilyRecord(), {label: "same", value: Float32Array.of(1, 2, 3, 4)}));
    source.records.Append(Object.assign(new WriterFamilyRecord(), {label: "same", value: Float32Array.of(5, 6, 7, 8)}));
    const f = new Fixture();
    for (const name of ["WriterFamilyRecords", "records", "same"])
    {
        f.S(name);
    }
    const packed = concat([i32(2), u16(24), u16(2), new Uint8Array(6), floats([1, 2, 3, 4]),
        u16(2), new Uint8Array(6), floats([5, 6, 7, 8])]);
    assert.deepEqual(blackBytes(new Blue.BlackWriter(), source), f.Finish(f.Object(1, "WriterFamilyRecords", [["records", packed]])));
});

test("Red and Graph structure formats carry the native definition and positional records", () =>
{
    const source = new WriterFamilyRecords();
    source.records.Append(Object.assign(new WriterFamilyRecord(), {label: "sample", value: Float32Array.of(1, 2, 3, 4)}));
    const expected = {
        structure: source.records.GetStructureDefinition().map(row => [row.name, row.dataType, row.offset]),
        items: [["sample", [1, 2, 3, 4]]]
    };
    assert.deepEqual(parse(new Blue.YamlWriter().WriteObjectToString(source)).records, expected);
    assert.deepEqual(JSON.parse(new Blue.GraphWriter().WriteObjectToString(source)).records, expected);
});

test("all writers create comparison instances even with defaults included, without Initialize", () =>
{
    let created = 0;
    let initialized = 0;
    class WriterFamilyDefaultHooks extends Blue.IInitialize
    {
        value = 0;
        constructor()
        {
            super();
            created++;
        }
        Initialize()
        {
            initialized++;
            return true;
        }
    }
    meta.decorateField(WriterFamilyDefaultHooks, "value", type.int32);
    be.define({name: "WriterFamilyDefaultHooks", inherit: [Blue.IInitialize], interfaces: [Blue.IInitialize],
        members: [[be.ATTR, "value", be.PERSIST]]})(WriterFamilyDefaultHooks);
    const source = new WriterFamilyDefaultHooks();
    for (const Writer of [Blue.BlackWriter, Blue.YamlWriter, Blue.GraphWriter])
    {
        const writer = new Writer();
        writer.skipDefaults = false;
        const before = created;
        writer.WriteObjectToStream(source, new Blue.MemStream());
        writer.WriteObjectToStream(source, new Blue.MemStream());
        assert.equal(created - before, 2, Writer.name);
        assert.equal(initialized, 0, Writer.name);
    }
});

test("Graph text keeps declared JSON number conversions and writes a 64-bit integer as its [high, low] words", () =>
{
    class WriterFamilyNumbers extends Blue.IRoot
    {
        single = NaN;
        double = Infinity;
        wide = 9223372036854775807n;
        negativeZero = -0;
    }
    meta.decorateField(WriterFamilyNumbers, "single", type.float32);
    meta.decorateField(WriterFamilyNumbers, "double", type.float64);
    meta.decorateField(WriterFamilyNumbers, "wide", type.int64);
    meta.decorateField(WriterFamilyNumbers, "negativeZero", type.float32);
    be.define({name: "WriterFamilyNumbers", inherit: [Blue.IRoot], members: [
        [be.ATTR, "single", be.PERSIST], [be.ATTR, "double", be.PERSIST],
        [be.ATTR, "wide", be.PERSIST], [be.ATTR, "negativeZero", be.PERSIST]
    ]})(WriterFamilyNumbers);
    const writer = new Blue.GraphWriter();
    writer.skipDefaults = false;
    assert.equal(writer.WriteObjectToString(new WriterFamilyNumbers()),
        '{"_type":"WriterFamilyNumbers","single":"NaN","double":"Infinity","wide":[2147483647,4294967295],"negativeZero":0}');
});

test("selected Black and Red structure output round-trips through their maintained native readers", () =>
{
    const source = new WriterFamilyRecords();
    source.records.Append(Object.assign(new WriterFamilyRecord(), {label: "sample", value: Float32Array.of(1, 2, 3, 4)}));
    const blackReader = new BlackReader();
    blackReader.SetDoInitialize(false);
    const black = blackReader.ReadFromStream(blackBytes(new Blue.BlackWriter(), source));
    const red = new Blue.YamlReader().CreateObjectFromString(new Blue.YamlWriter().WriteObjectToString(source));
    for (const restored of [black, red])
    {
        assert.equal(restored.records.constructor, BlueStructureList);
        assert.equal(restored.records.GetSize(), 1);
        assert.equal(restored.records.GetAt(0).constructor, WriterFamilyRecord);
        assert.equal(restored.records.GetAt(0).label, "sample");
        assert.deepEqual(Array.from(restored.records.GetAt(0).value), [1, 2, 3, 4]);
    }
});


test("Graph writer owns JS cleanup in OnDestruct and ends once", () =>
{
    const writer = new Blue.GraphWriter();
    const events = writer._events;
    const classes = writer._classEventMap;
    writer._dataStream = {};
    writer._anchorNumber = 7;
    events.push({ held: true });
    classes.set({}, {});
    writer.OnDestruct({ reason: "cleanup control" });
    assert.equal(writer._dataStream, null);
    assert.equal(writer._anchorNumber, 0);
    assert.equal(events.length, 0);
    assert.equal(classes.size, 0);
    assert.equal(Object.hasOwn(Blue.GraphWriter.prototype, "_Destructor"), false);
    events.push({ held: true });
    classes.set({}, {});
    writer._dataStream = {};
    writer._anchorNumber = 8;
    assert.equal(writer.Destruct(), true);
    assert.equal(writer.IsDestructed(), true);
    assert.equal(writer._dataStream, null);
    assert.equal(writer._anchorNumber, 0);
    assert.equal(events.length, 0);
    assert.equal(classes.size, 0);
    assert.equal(writer.Destruct(), false);
});

test("native Yaml writer retains its written destructor cleanup", () =>
{
    const writer = new Blue.YamlWriter();
    assert.equal(Object.hasOwn(Blue.YamlWriter.prototype, "_Destructor"), true);
    assert.equal(Object.hasOwn(Blue.YamlWriter.prototype, "OnDestruct"), false);
    writer._dataStream = {};
    writer._anchorNumber = 9;
    writer._events.push({ held: true });
    writer._classEventMap.set({}, {});
    assert.equal(writer.Destruct(), true);
    assert.equal(writer.IsDestructed(), true);
    assert.equal(writer._dataStream, null);
    assert.equal(writer._anchorNumber, 0);
    assert.equal(writer._events.length, 0);
    assert.equal(writer._classEventMap.size, 0);
    assert.equal(writer.Destruct(), false);
});
