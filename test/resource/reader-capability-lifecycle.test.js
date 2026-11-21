import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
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

    // One host class per interface table, each declared in its bag: the notifying one, then one that also initializes.
    const DefineHost = (name, interfaces) =>
    {
        class Host
        {
            value = 0;
            calls = [];
            Initialize() { this.calls.push([ "initialize", this.value ]); return true; }
            OnModified(member) { this.calls.push([ member, this.value ]); return true; }
        }
        meta.decorateField(Host, "value", type.uint32);
        be.define({
            name,
            interfaces,
            members: [
                [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ]
            ]
        })(Host);
        return name;
    };
    const notifying = DefineHost("ReaderCapabilitiesNotify", [ INotify ]);
    const initializing = DefineHost("ReaderCapabilitiesInitialize", [ INotify, IInitialize ]);

    const reads = [
        (name, initialize) =>
        {
            const f = new Fixture();
            const data = f.Finish(f.Object(1, name, [ [ "value", u32(7) ] ]));
            const reader = new BlackReader();
            reader.SetDoInitialize(initialize);
            const object = reader.ReadFromStream(data);
            assert.ok(object, reader.GetErrorMessage());
            return object;
        },
        (name, initialize) =>
        {
            const reader = new YamlReader();
            reader.SetDoInitialize(initialize);
            return reader.CreateObjectFromString(`type: ${name}\nvalue: 7\n`);
        }
    ];
    const expectCalls = (name, calls, initialize = true) =>
    {
        for (const read of reads)
        {
            const object = read(name, initialize);
            assert.equal(object.value, 7);
            assert.deepEqual(object.calls, calls);
        }
    };

    expectCalls(notifying, [ [ "value", 7 ] ]);
    expectCalls(initializing, [ [ "initialize", 7 ] ]);
    expectCalls(initializing, [], false);

    const classes = new BlueClasses();
    const registration = classes.GetClassRegistration("IInitialize");
    assert.equal(registration.type, IInitialize);
    try
    {
        classes.UnregisterClasses([ { name: "IInitialize" } ]);
        expectCalls(initializing, [ [ "value", 7 ] ]);
    }
    finally
    {
        classes.RegisterClasses([ registration ]);
    }
    expectCalls(initializing, [ [ "initialize", 7 ] ]);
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
    meta.decorateField(Host, "bytes", type.binary);
    be.define({
        name: "ReaderCapabilitiesBinary",
        interfaces: [ ICustomPersist ],
        members: [
            [ be.ATTR, "bytes", be.PERSISTONLY ]
        ]
    })(Host);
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
