import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { exposure as be } from "../../src/blue/exposure/be.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { BlueRttiValue } from "../../src/blue/exposure/BlueRttiValue.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

test("GetRtti projects visible members before methods in the declared exposure chain", () =>
{
    class Base
    {
        baseValue = 1;
        inheritedOnly = 2;
        fallbackValue = 7;
        suppressed = 3;
        hidden = 4;
        baseMethod() {}
    }
    CjsSchema.decorateMethod(Base, "baseMethod", be.mapMethod());
    CjsSchema.be.define(Base, { name: "BlueRttiSourceBase", fields: {
        baseValue: [ be.mapAttribute(be.READ, "shared"), type.uint32 ],
        inheritedOnly: [ be.mapAttribute(be.READ), type.uint32 ],
        suppressed: [ be.mapAttribute(be.READ), type.uint32 ],
        fallbackValue: [ be.mapAttribute(be.READ, "fallback"), type.uint32 ],
        hidden: [ be.mapAttribute(be.PERSISTONLY), type.uint32 ]
    } });

    class Derived extends Base
    {
        ownValue = 5;
        ours = 6;
        hiddenFallback = 8;
        get visible() { return this.ownValue; }
        collidedMethod() {}
        hiddenMethod() {}
        inheritedCollision() {}
        ownMethod() {}
    }
    CjsSchema.hideInherited([ "suppressed" ])(Derived);
    CjsSchema.decorateMethod(Derived, "collidedMethod", be.mapMethod("visible"));
    CjsSchema.decorateMethod(Derived, "hiddenMethod", be.mapMethod("hidden"));
    CjsSchema.decorateMethod(Derived, "ownMethod", be.mapMethod());
    CjsSchema.decorateMethod(Derived, "inheritedCollision", be.mapMethod("inheritedOnly"));
    CjsSchema.be.chainTo(Base)(Derived);
    CjsSchema.be.define(Derived, { name: "BlueRttiSourceDerived", fields: {
        ownValue: [ be.mapAttribute(be.READ, "shared"), type.uint32 ],
        ours: [ meta.mapAttribute(meta.READ), type.uint32 ],
        hiddenFallback: [ be.mapAttribute(be.PERSISTONLY, "fallback"), type.uint32 ],
        visible: [ be.mapPropertyReadOnly(), type.uint32 ]
    } });

    class Unchained extends Base {}
    CjsSchema.be.define(Unchained, { name: "BlueRttiSourceUnchained" });

    const classes = new BlueClasses();
    const info = ClassInfo.exposeToBlue(Derived);
    const rtti = classes.GetRtti(info);
    assert.equal(classes.GetRtti(info), rtti);

    // Carbon inserts the first visible row, before any methods (BlueClasses.cpp:82-125,180-187).
    const row = (record, key) => record.memberTable.find(entry => entry.key === key);
    for (const [name, entry] of [
        [ "shared", row(info, "ownValue") ],
        [ "inheritedOnly", row(info.parentClassInfo, "inheritedOnly") ],
        [ "fallback", row(info.parentClassInfo, "fallbackValue") ],
        [ "ours", row(info, "ours") ]
    ])
    {
        const value = rtti.FindAttribute(name);
        assert.ok(value instanceof BlueRttiValue);
        assert.equal(value.type, BlueRttiValue.Type.var);
        assert.equal(value.var, entry);
        assert.equal(rtti.FindMethod(name).var, entry);
    }
    const property = rtti.FindMethod("visible");
    assert.equal(property.type, BlueRttiValue.Type.pyproperty);
    assert.equal(property.pyProperty, row(info, "visible"));
    assert.equal(rtti.FindAttribute("visible").pyProperty, property.pyProperty);
    const method = rtti.FindMethod("hidden");
    const repeatedMethod = rtti.FindMethod("hidden");
    assert.equal(method.type, BlueRttiValue.Type.pymethod);
    assert.notEqual(repeatedMethod, method);
    assert.equal(method.pyMethod, info.pyMethodTable.find(each => each.key === "hiddenMethod"));
    assert.equal(repeatedMethod.pyMethod, method.pyMethod);
    assert.deepEqual(rtti.GetMethodsAsList(), [ "hidden", "ownMethod", "baseMethod" ]);
    for (const name of [ "hidden", "suppressed", "missing" ]) assert.equal(rtti.FindAttribute(name), null);
    for (const name of [ "suppressed", "missing" ]) assert.equal(rtti.FindMethod(name), null);

    const unchained = classes.GetRtti(ClassInfo.exposeToBlue(Unchained));
    assert.equal(unchained.FindAttribute("inheritedOnly"), null);
    assert.equal(unchained.FindMethod("baseMethod"), null);
});

test("a held RTTI view follows its ClassInfo after recompilation and returns fresh wrappers", () =>
{
    class Base { value = 1; }
    CjsSchema.be.define(Base, { name: "BlueRttiSourceLiveBase", fields: {
        value: [ be.mapAttribute(be.READ), type.uint32 ]
    } });
    class Child extends Base {}
    CjsSchema.be.define(Child, { name: "BlueRttiSourceLiveChild" });

    const classes = new BlueClasses();
    const info = ClassInfo.exposeToBlue(Child);
    const held = classes.GetRtti(info);
    assert.equal(held.FindAttribute("value"), null);

    CjsSchema.be.chainTo(Base)(Child);
    assert.equal(ClassInfo.exposeToBlue(Child), info);
    const current = classes.GetRtti(info);
    assert.notEqual(current, held, "GetRtti caches a facade until recompilation");
    assert.equal(classes.GetRtti(info), current);

    const first = held.FindAttribute("value");
    const second = held.FindAttribute("value");
    assert.ok(first instanceof BlueRttiValue);
    assert.ok(second instanceof BlueRttiValue);
    assert.notEqual(first, second);
    assert.equal(first.var, info.parentClassInfo.memberTable[0]);
    assert.equal(second.var, first.var);
    assert.equal(current.FindMethod("value").var, first.var);
});
