import assert from "node:assert/strict";
import test from "node:test";
import { Copier } from "../../src/blue/exposure/Copier.js";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { BeClasses, unregisterClass } from "../../src/global/blueexposure/registry.js";

test("Copier creates through the source constructor's canonical registration", () =>
{
    const be = CjsSchema.exposure;
    const name = "CopierFactoryCanonical", alias = "CopierFactoryAlias";
    class Source { value = 0; }
    CjsSchema.meta.decorateField(Source, "value", type.uint32);
    CjsSchema.exposure.define({ name, members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Source);
    const source = Object.assign(new Source(), { value: 9 });
    const copier = new Copier();
    let aliasCalls = 0;
    assert.equal(BeClasses, null, "raw Copier can copy without bootstrapping BlueClasses");

    try
    {
        assert.equal(ClassInfo.registerClassInfo({ name: alias, type: Source, createFn()
        {
            aliasCalls++;
            return new Source();
        } }), true);
        assert.equal(unregisterClass(name), true);
        // Carbon resolves the source's class ID before allocation (Copier.cpp:61,85).
        assert.equal(copier.CopyTo(source), null);
        const destination = new Source();
        assert.equal(copier.CopyTo(source, destination), destination);
        assert.equal(destination.value, 9);

        const target = new Source();
        const failure = new Error("canonical factory failed");
        let factory = () => target;
        assert.equal(ClassInfo.registerClassInfo({ name, type: Source, createFn() { return factory(); } }), true);
        assert.equal(copier.CopyTo(source), target);
        assert.equal(target.value, 9);
        factory = () => null;
        assert.equal(copier.CopyTo(source), null);
        factory = () => { throw failure; };
        assert.throws(() => copier.CopyTo(source), error => error === failure);

        class Child extends Source {}
        assert.equal(getRegisteredClassName(Child), name);
        assert.equal(copier.CopyTo(new Child()), null);

        let replacementCalls = 0;
        class Replacement {}
        assert.equal(unregisterClass(name), true);
        assert.equal(ClassInfo.registerClassInfo({ name, type: Replacement, createFn()
        {
            replacementCalls++;
            return new Replacement();
        } }), true);
        assert.equal(copier.CopyTo(source), null);
        assert.equal(replacementCalls, 0);
        assert.equal(aliasCalls, 0);
    }
    finally
    {
        unregisterClass(name);
        unregisterClass(alias);
    }
});
