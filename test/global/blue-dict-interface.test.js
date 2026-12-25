import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueDict, MemStream, IBlueDict, IRoot, IRootWriter, BlueClasses } from "../../npm/dist/blue/index.js";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { GraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { GraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";

class WriterDictionary extends IBlueDict
{
    entries = [];

    GetLength()
    {
        return this.entries.length;
    }

    GetKey(index)
    {
        return this.entries[index][0];
    }

    Subscript(key)
    {
        return this.entries.find(entry => entry[0] === key)[1];
    }

    AssignSubscript(key, value)
    {
        this.entries.push([key, value]);
        return true;
    }
}
be.define({ name: "WriterDictionary", inherit: [IBlueDict], interfaces: [IBlueDict], members: [] })(WriterDictionary);

/** A Blue object whose class adds nothing but its exposure: IRoot is an interface, so a test needs a class. */
class PlainRoot extends IRoot {}
be.define({ name: "BlueDictInterfacePlainRoot", inherit: [ IRoot ] })(PlainRoot);

test("IBlueDict declares four abstract obligations and retains root identity", () =>
{
    const raw = Object.create(IBlueDict.prototype);
    for (const [name, args] of [["GetLength", ""], ["Subscript", "key"], ["AssignSubscript", "key, value"], ["GetKey", "index"]])
    {
        assert.throws(() => raw[name](), {message: `IBlueDict.${name}(${args}) must be implemented.`});
    }
    const dict = new WriterDictionary();
    assert.equal(blue.classes.QueryThisInterface(dict, IBlueDict, WriterDictionary), dict);
    assert.equal(blue.classes.QueryThisInterface(dict, IRoot, WriterDictionary), dict);
    assert.equal(blue.classes.QueryThisInterface(new PlainRoot(), IBlueDict, PlainRoot, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
});

test("native writer dictionary loop preserves names, object identity, null and framing order", () =>
{
    class RecordingWriter extends IRootWriter
    {
        calls = [];
        _WriteVectorBegin(size)
        {
            this.calls.push(["begin", size]);
        }
        _WriteChar(key)
        {
            this.calls.push(["key", key]);
        }
        _WriteIRoot(value)
        {
            this.calls.push(["object", value]);
        }
        _WriteVectorEnd(size)
        {
            this.calls.push(["end", size]);
        }
    }
    const child = new PlainRoot();
    const dict = new WriterDictionary();
    dict.AssignSubscript("first", child);
    dict.AssignSubscript("second", child);
    dict.AssignSubscript("empty", null);
    const writer = new RecordingWriter();
    writer._WriteDict(dict);
    assert.deepEqual(writer.calls, [
        ["begin", 3], ["key", "first"], ["object", child],
        ["key", "second"], ["object", child], ["key", "empty"], ["object", null], ["end", 3]
    ]);
});

test("live BlueDict embedded file roundtrips retain non-null keys and shared children", () =>
{
    class Child extends IRoot
    {
        value = 0;
    }
    meta.decorateField(Child, "value", type.int32);
    be.define({ name: "LiveDictionaryFormatChild", inherit: [IRoot], members: [[be.ATTR, "value", be.PERSIST]] })(Child);

    class Owner extends IRoot
    {
        dictionary = new BlueDict();
    }
    meta.decorateField(Owner, "dictionary", type.object.embed("IBlueDict"));
    be.define({ name: "LiveDictionaryFormatOwner", inherit: [IRoot], members: [[be.ATTR, "dictionary", be.PERSIST]] })(Owner);

    const source = new Owner();
    const child = new Child();
    child.value = 9;
    source.dictionary.AssignSubscript("first", child);
    source.dictionary.AssignSubscript("second", child);
    const formats = [
        ["Graph", () => new GraphReader().CreateObjectFromString(new GraphWriter().WriteObjectToString(source))],
        ["Red", () => new YamlReader().CreateObjectFromString(new YamlWriter().WriteObjectToString(source))],
        ["Black", () =>
        {
            const stream = new MemStream();
            new BlackWriter().WriteObjectToStream(source, stream);
            const bytes = stream.LockData().slice(0, stream.GetSize());
            stream.UnlockData();
            const reader = new BlackReader();
            const result = reader.ReadFromStream(bytes);
            assert.notEqual(result, null, reader.GetErrorMessage());
            return result;
        }]
    ];
    for (const [name, read] of formats)
    {
        const result = read();
        assert.equal(result.constructor, Owner, name);
        assert.equal(result.dictionary.constructor, BlueDict, name);
        assert.equal(result.dictionary.GetLength(), 2, name);
        const first = result.dictionary.Subscript("first");
        assert.equal(first.constructor, Child, name);
        assert.equal(first.value, 9, name);
        assert.equal(result.dictionary.Subscript("second"), first, name);
        assert.notEqual(first, child, name);
    }
});
