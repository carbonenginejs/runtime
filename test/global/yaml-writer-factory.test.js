import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
import { YamlWriter } from "../../src/blue/formats/yaml/YamlWriter.js";
import { DictWriter } from "../../src/blue/formats/graph/DictWriter.js";
import { registerClassInfo } from "../../src/global/blueexposure/compileRecord.js";
import { unregisterClass } from "../../src/global/blueexposure/registry.js";

test("writer defaults come from the factory registered for the instance's class ID", () =>
{
    const be = CjsSchema.exposure;
    const name = "YamlWriterCanonicalDefaults";
    let initialized = 0, factoryCalls = 0;
    class Source
    {
        value = 1;
        Initialize() { initialized++; return true; }
    }
    let factory = () => Object.assign(new Source(), { value: 7 });
    assert.equal(registerClassInfo({ name, type: Source, createFn()
    {
        factoryCalls++;
        return factory();
    } }), true);
    CjsSchema.meta.decorateField(Source, "value", type.int32);
    CjsSchema.exposure.define({ name, interfaces: [ IInitialize ], members: [
        [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
    ] })(Source);
    const source = new Source(), writer = new YamlWriter();
    const write = value => writer.WriteObjectToString(value);
    const all = `type: ${name}\nvalue: 1\n`;

    try
    {
        // Carbon creates the default instance from instance.ClassType()'s class ID (IRootWriter.cpp:23-30).
        const serialized = write(source);
        assert.equal(serialized, all);
        const reader = new YamlReader();
        reader.SetDoInitialize(false);
        assert.equal(reader.CreateObjectFromString(serialized).value, 1);

        factory = () => null;
        assert.equal(write(source), all);
        factory = () => new Source();
        assert.equal(write(source), `type: ${name}\n`);

        // An unexposed subclass's ClassType() is its parent's, so the parent's factory makes its defaults.
        class Child extends Source {}
        const beforeChild = factoryCalls;
        assert.equal(write(new Child()), `type: ${name}\n`);
        assert.equal(factoryCalls, beforeChild + 1);

        const failure = new Error("canonical defaults failed");
        factory = () => { throw failure; };
        assert.throws(() => write(source), error => error === failure);
        const beforeOverrides = factoryCalls;
        const dictWriter = new DictWriter();
        assert.deepEqual(dictWriter.WriteObject(source, {}, { skipDefaults: true, defaultInstance: new Source() }), {});
        assert.deepEqual(dictWriter.WriteObject(source, {}, { skipDefaults: false }), { value: 1 });
        assert.equal(factoryCalls, beforeOverrides);
        assert.equal(initialized, 0);
    }
    finally
    {
        unregisterClass(name);
    }
});
