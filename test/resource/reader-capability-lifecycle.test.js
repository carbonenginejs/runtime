import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { ICustomPersist } from "../../src/blue/exposure/ICustomPersist.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { BlackReader } from "../../src/blue/formats/black/BlackReader.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
import { Fixture, concat, u32 } from "../support/blackFixture.js";

test("Black and YAML use the registered IInitialize interface to choose between initialization and notification", () =>
{
    const be = CjsSchema.exposure;
    const name = "ReaderCapabilitiesLateInitialize";
    class Host
    {
        value = 0;
        calls = [];
        Initialize() { this.calls.push([ "initialize", this.value ]); return true; }
        OnModified(member) { this.calls.push([ member, this.value ]); return true; }
    }
    CjsSchema.exposure.define({ name, fields: {
        value: [ be.mapAttribute(be.READWRITE | be.PERSIST | be.NOTIFY), type.uint32 ]
    } })(Host);
    be.mapInterface(INotify)(Host);
    const f = new Fixture();
    const data = f.Finish(f.Object(1, name, [ [ "value", u32(7) ] ]));
    const text = `type: ${name}\nvalue: 7\n`;
    const reads = [
        initialize =>
        {
            const reader = new BlackReader();
            reader.SetDoInitialize(initialize);
            const object = reader.ReadFromStream(data);
            assert.ok(object, reader.GetErrorMessage());
            return object;
        },
        initialize =>
        {
            const reader = new YamlReader();
            reader.SetDoInitialize(initialize);
            return reader.CreateObjectFromString(text);
        }
    ];
    const expectCalls = (calls, initialize = true) =>
    {
        for (const read of reads)
        {
            const object = read(initialize);
            assert.equal(object.value, 7);
            assert.deepEqual(object.calls, calls);
        }
    };

    expectCalls([ [ "value", 7 ] ]);
    be.mapInterface(IInitialize)(Host);
    expectCalls([ [ "initialize", 7 ] ]);
    expectCalls([], false);

    const classes = new BlueClasses();
    const registration = classes.GetClassRegistration("IInitialize");
    assert.equal(registration.type, IInitialize);
    try
    {
        classes.UnregisterClasses([ { name: "IInitialize" } ]);
        expectCalls([ [ "value", 7 ] ]);
    }
    finally
    {
        classes.RegisterClasses([ registration ]);
    }
    expectCalls([ [ "initialize", 7 ] ]);
});

test("Black leaves the binary size field unread without the registered ICustomPersist interface", () =>
{
    const be = CjsSchema.exposure;
    class Host
    {
        bytes = new Uint8Array();
        AllocateReadBuffer(_name, size) { return new Uint8Array(size); }
        SetBufferAndSize(_name, bytes) { this.bytes = bytes; }
    }
    be.mapInterface(ICustomPersist)(Host);
    CjsSchema.exposure.define({ name: "ReaderCapabilitiesBinary", fields: {
        bytes: [ be.mapAttribute(be.PERSISTONLY), type.binary ]
    } })(Host);
    const definition = ClassInfo.exposeToBlue(Host);
    const block = concat([ u32(2), Uint8Array.of(7, 9) ]);
    const read = () =>
    {
        const reader = new BlackReader(), host = new Host();
        reader._data = new DataView(block.buffer, block.byteOffset, block.byteLength);
        reader.HandleAttribute("bytes", host, definition, null);
        return [ reader._curData, Array.from(host.bytes) ];
    };
    assert.deepEqual(read(), [ block.byteLength, [ 7, 9 ] ]);

    const classes = new BlueClasses();
    const registration = classes.GetClassRegistration("ICustomPersist");
    assert.equal(registration.type, ICustomPersist);
    try
    {
        classes.UnregisterClasses([ { name: "ICustomPersist" } ]);
        // Carbon leaves the stream at the size field when QueryInterface fails (IRootReader.cpp:84-88).
        assert.deepEqual(read(), [ 0, [] ]);
    }
    finally
    {
        classes.RegisterClasses([ registration ]);
    }
    assert.deepEqual(read(), [ block.byteLength, [ 7, 9 ] ]);
});
