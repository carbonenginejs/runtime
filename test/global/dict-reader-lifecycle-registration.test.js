import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { carbonInterfaceDecorator } from "../../src/blue/compose/interface.js";

const be = CjsSchema.exposure;

for (const declarations of [ false, true ])
{
    const mode = declarations ? "declared" : "default";
    const read = (name, value, options = {}, doInitialize = true) =>
    {
        const reader = new DictReader({ declarations, strict: true, ...options });
        reader._doInitialize = doInitialize;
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
        CjsSchema.meta.decorateField(Host, "value", type.int32);
        CjsSchema.exposure.define({ name, interfaces: [ INotify, IInitialize ], members: [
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

    test(`DictReader (${mode}) validates unnamed mappings only when completing initialization`, () =>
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
        const define = (Ctor, variant, mapped = []) =>
        {
            const name = `DictLifecycle${mode}${variant}`;
            CjsSchema.meta.decorateField(Ctor, "value", type.int32);
            CjsSchema.exposure.define({ name, interfaces: [ ...mapped, IInitialize ], members: [
                [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
            ] })(Ctor);
            return name;
        };
        class Invalid extends Host {}
        class UnnamedTableless {}
        const invalid = define(Invalid, "Invalid", [ UnnamedTableless ]);
        assert.throws(() => read(invalid, 9), {
            name: "TypeError",
            message: "Reader interface mappings require a declared class identity."
        });
        assert.equal(latest.value, 9, "validation occurs after the member is populated");
        assert.deepEqual(calls, [], "validation precedes Initialize");
        assert.equal(read(invalid, 8, { initialize: false }).value, 8);
        assert.equal(read(invalid, 8, {}, false).value, 8);
        assert.deepEqual(calls, []);

        class Valid extends Host {}
        class UnnamedTemplate {}
        // Only compose gives a class its own table without a name: a define always names the class.
        carbonInterfaceDecorator([])(UnnamedTemplate);
        const valid = define(Valid, "Valid", [ UnnamedTemplate ]);
        assert.equal(read(valid, 7).value, 7);
        assert.throws(() => read(valid, 9), error => error === failure);
        assert.deepEqual(calls, [ 7, 9 ]);
    });
}

