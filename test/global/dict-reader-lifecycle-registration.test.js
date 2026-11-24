import assert from "node:assert/strict";
import test from "node:test";
import { type, be, meta } from "../../src/blue/schema/index.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";

for (const declarations of [ false, true ])
{
    const mode = declarations ? "declared" : "default";
    const read = (name, value, options = {}, doInitialize = true) =>
    {
        const reader = DictReader.convertOptionsToCarbon({ skipInitialize: options.initialize === false });
        if (!doInitialize) reader._doInitialize = false;
        return reader.CreateObject({ _type: name, value });
    };

    test(`DictReader (${mode}) dispatches the current registered lifecycle after assigning members`, () =>
    {
        const name = `DictLifecycle${mode}`;
        class Host
        {
            value = 0;
            calls = [];
            Initialize() { this.calls.push([ "initialize", this.value ]); return true; }
            OnModified(member) { this.calls.push([ member, this.value ]); return true; }
        }
        meta.decorateField(Host, "value", type.int32);
        be.define({ name, interfaces: [ INotify, IInitialize ], members: [
            [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ]
        ] })(Host);
        const expect = (calls, options, doInitialize) =>
        {
            const host = read(name, 7, options, doInitialize);
            assert.equal(host.value, 7);
            assert.deepEqual(host.calls, calls);
        };

        const classes = new BlueClasses();
        expect([ [ "initialize", 7 ] ]);
        expect([], { initialize: false });
        expect([], {}, false);

        const initialize = classes.GetClassRegistration("IInitialize");
        try
        {
            classes.UnregisterClasses([ { name: "IInitialize" } ]);
            expect([ [ "value", 7 ] ]);
            expect([ [ "value", 7 ] ], { initialize: false });
            expect([ [ "value", 7 ] ], {}, false);
        }
        finally
        {
            classes.RegisterClasses([ initialize ]);
        }
        expect([ [ "initialize", 7 ] ]);
    });

    test(`DictReader (${mode}) initializes once its members are read, and Initialize's throw reaches the caller`, () =>
    {
        let latest, calls = [];
        const failure = new Error("initialize failed");
        class Host
        {
            value = 0;
            constructor() { latest = this; }
            Initialize()
            {
                calls.push(this.value);
                if (this.value === 9) throw failure;
                return true;
            }
        }
        const define = (Ctor, variant) =>
        {
            const name = `DictLifecycle${mode}${variant}`;
            meta.decorateField(Ctor, "value", type.int32);
            be.define({ name, interfaces: [ IInitialize ], members: [
                [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
            ] })(Ctor);
            return name;
        };
        class Valid extends Host {}
        const valid = define(Valid, "Valid");
        assert.equal(read(valid, 8, { initialize: false }).value, 8);
        assert.equal(read(valid, 8, {}, false).value, 8);
        assert.deepEqual(calls, []);
        assert.equal(read(valid, 7).value, 7);
        assert.throws(() => read(valid, 9), error => error === failure);
        assert.equal(latest.value, 9, "Initialize follows the member");
        assert.deepEqual(calls, [ 7, 9 ]);
    });
}

