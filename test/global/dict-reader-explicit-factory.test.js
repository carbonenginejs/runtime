import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { unregisterClass } from "../../src/global/blueexposure/registry.js";

const be = CjsSchema.exposure;

test("default DictReader honors an explicit type's exact registered factory", () =>
{
    const name = "DictReaderExplicitFactory", alias = "DictReaderExplicitFactoryAlias";
    let ordinaryConstructions = 0, aliasCalls = 0, replacementCalls = 0, aliasFactory;
    class Host
    {
        value = 0;
        constructor() { ordinaryConstructions++; }
    }
    CjsSchema.meta.decorateField(Host, "value", type.int32);
    CjsSchema.exposure.define({ name, members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ] })(Host);
    const aliased = new Host(), replacement = new Host();
    ordinaryConstructions = 0;
    aliasFactory = () => aliased;
    const read = (_type, value) => new DictReader().CreateObject({ _type, value });

    try
    {
        assert.equal(ClassInfo.registerClassInfo({ name: alias, type: Host, createFn()
        {
            aliasCalls++;
            return aliasFactory();
        } }), true);

        // Carbon resolves the dictionary's type and creates by that registration (DictReader.cpp:50-81).
        assert.equal(read(alias, 7), aliased);
        assert.equal(aliased.value, 7);
        assert.equal(CjsGraph.from(name, { _type: alias, value: 8 }), aliased);
        assert.equal(aliased.value, 8);

        aliasFactory = () => null;
        assert.throws(() => read(alias, 9), /Failed to create an instance/);
        const failure = new Error("alias factory failed");
        aliasFactory = () => { throw failure; };
        assert.throws(() => read(alias, 10), error => error === failure);
        assert.equal(aliased.value, 8);
        assert.equal(aliasCalls, 4);
        assert.equal(ordinaryConstructions, 0);

        assert.equal(unregisterClass(name), true);
        assert.throws(() => read(name, 11), /not found in the Blue class registry/);
        assert.equal(ClassInfo.registerClassInfo({ name, type: Host, createFn()
        {
            replacementCalls++;
            return replacement;
        } }), true);
        assert.equal(read(name, 12), replacement);
        assert.equal(replacement.value, 12);
        assert.equal(replacementCalls, 1);
        assert.equal(aliasCalls, 4);

        // An unnamed bag with a supplied constructor keeps the existing first-live registration fallback.
        aliasFactory = () => aliased;
        assert.equal(new DictReader().CreateObject({ value: 13 }, Host), aliased);
        assert.equal(aliased.value, 13);
        assert.equal(aliasCalls, 5);
        assert.equal(ordinaryConstructions, 0);
    }
    finally
    {
        unregisterClass(name);
        unregisterClass(alias);
    }
});

test("default DictReader preserves class-owned from precedence and call context", () =>
{
    const name = "DictReaderExplicitFactoryOverride", alias = "DictReaderExplicitFactoryOverrideAlias";
    const source = { _type: alias, value: 5 };
    const sentinel = {};
    let calls = 0;
    class Host
    {
        static from(values, options)
        {
            calls++;
            assert.equal(this, Host);
            assert.equal(values, source);
            assert.equal(options.initialize, false);
            assert.equal(options.privateOption, sentinel);
            assert.equal(options.importContext, anchors);
            return instance;
        }
    }
    CjsSchema.exposure.define({ name })(Host);
    const instance = new Host();
    const reader = new DictReader({ initialize: false, privateOption: sentinel });
    const anchors = reader._anchors;
    try
    {
        assert.equal(ClassInfo.registerClassInfo({ name: alias, type: Host, createFn()
        {
            assert.fail("the alias factory cannot replace a class-owned from method");
        } }), true);
        assert.equal(reader.CreateObject(source), instance);
        assert.equal(calls, 1);
    }
    finally
    {
        unregisterClass(name);
        unregisterClass(alias);
    }
});

