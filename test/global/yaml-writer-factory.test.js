import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
import { YamlWriter } from "../../src/blue/formats/yaml/YamlWriter.js";
import { DictWriter } from "../../src/blue/formats/graph/DictWriter.js";
import { registerClassInfo } from "../../src/blue/schema/compileClassInfo.js";

test("writer defaults follow the canonical registration without falling back to an alias", () =>
{
    const be = CjsSchema.exposure;
    const name = "YamlWriterCanonicalDefaults", alias = "YamlWriterCanonicalDefaultsAlias";
    let initialized = 0, aliasCalls = 0, factoryCalls = 0;
    class Source
    {
        value = 1;
        Initialize() { initialized++; return true; }
    }
    be.mapInterface(IInitialize)(Source);
    CjsSchema.be.define(Source, { name, fields: {
        value: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.int32 ]
    } });
    const source = new Source(), writer = new YamlWriter();
    const write = value => writer.WriteObjectToString(value);
    const all = `type: ${name}\nvalue: 1\n`;

    try
    {
        assert.equal(registerClassInfo({ name: alias, type: Source, createFn()
        {
            aliasCalls++;
            return new Source();
        } }), true);
        assert.equal(CjsSchema.deleteConstructor(name), true);
        // Carbon compares using the factory for the source's class ID (IRootWriter.cpp:23-30).
        assert.equal(write(source), all);

        let factory = () => Object.assign(new Source(), { value: 7 });
        assert.equal(registerClassInfo({ name, type: Source, createFn()
        {
            factoryCalls++;
            return factory();
        } }), true);
        const serialized = write(source);
        assert.equal(serialized, all);
        const reader = new YamlReader();
        reader.SetDoInitialize(false);
        assert.equal(reader.CreateObjectFromString(serialized).value, 1);

        factory = () => null;
        assert.equal(write(source), all);
        factory = () => new Source();
        assert.equal(write(source), `type: ${name}\n`);

        class Child extends Source {}
        CjsSchema.decorateField(Child, "value", be.mapAttribute(be.READWRITE | be.PERSIST), type.int32);
        // This unregistered class inherits the text name, but has no factory of its own.
        const beforeChild = factoryCalls;
        assert.equal(CjsSchema.getClassName(Child), name);
        assert.equal(write(new Child()), all);
        assert.equal(factoryCalls, beforeChild);

        const failure = new Error("canonical defaults failed");
        factory = () => { throw failure; };
        assert.throws(() => write(source), error => error === failure);
        const beforeOverrides = factoryCalls;
        const dictWriter = new DictWriter();
        assert.deepEqual(dictWriter.WriteObject(source, {}, { skipDefaults: true, defaultInstance: new Source() }), {});
        assert.deepEqual(dictWriter.WriteObject(source, {}, { skipDefaults: false }), { value: 1 });
        assert.equal(factoryCalls, beforeOverrides);
        assert.equal(aliasCalls, 0);
        assert.equal(initialized, 0);
    }
    finally
    {
        CjsSchema.deleteConstructor(name);
        CjsSchema.deleteConstructor(alias);
    }
});

