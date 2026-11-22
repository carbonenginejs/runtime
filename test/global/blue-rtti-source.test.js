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
    for (const key of [ "baseValue", "inheritedOnly", "suppressed", "fallbackValue", "hidden" ]) meta.decorateField(Base, key, type.uint32);
    CjsSchema.exposure.define({ name: "BlueRttiSourceBase", members: [
        [ be.ATTR, "shared", be.READ, "baseValue" ],
        [ be.ATTR, "inheritedOnly", be.READ ],
        [ be.ATTR, "suppressed", be.READ ],
        [ be.ATTR, "fallback", be.READ, "fallbackValue" ],
        [ be.ATTR, "hidden", be.PERSISTONLY ],
        [ be.METHOD, "baseMethod" ]
    ] })(Base);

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
    for (const key of [ "ownValue", "ours", "hiddenFallback", "visible" ]) meta.decorateField(Derived, key, type.uint32);
    CjsSchema.exposure.define({ name: "BlueRttiSourceDerived", chainTo: Base, members: [
        [ be.ATTR, "shared", be.READ, "ownValue" ],
        [ be.ATTR, "fallback", be.PERSISTONLY, "hiddenFallback" ],
        [ be.PROP_RO, "visible" ],
        [ be.METHOD, "visible", undefined, "collidedMethod" ],
        [ be.METHOD, "hidden", undefined, "hiddenMethod" ],
        [ be.METHOD, "ownMethod" ],
        [ be.METHOD, "inheritedOnly", undefined, "inheritedCollision" ],
        [ meta.ATTR, "ours", meta.READ ]
    ] })(Derived);

    class Unchained extends Base {}
    CjsSchema.exposure.define({ name: "BlueRttiSourceUnchained" })(Unchained);

    const classes = new BlueClasses();
    const info = ClassInfo.exposeToBlue(Derived);
    const rtti = classes.GetRtti(info);
    assert.equal(classes.GetRtti(info), rtti);

    // Carbon inserts the first visible row, before any methods (BlueClasses.cpp:82-125,180-187).
    const row = (record, key) => record.memberTable.find(entry => entry.key === key);
    for (const [name, entry] of [
        [ "shared", row(info, "ownValue") ],
        [ "inheritedOnly", row(info.parentClassInfo, "inheritedOnly") ],
        [ "suppressed", row(info.parentClassInfo, "suppressed") ],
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
    for (const name of [ "hidden", "missing" ]) assert.equal(rtti.FindAttribute(name), null);
    assert.equal(rtti.FindMethod("missing"), null);

    const unchained = classes.GetRtti(ClassInfo.exposeToBlue(Unchained));
    assert.equal(unchained.FindAttribute("inheritedOnly"), null);
    assert.equal(unchained.FindMethod("baseMethod"), null);
});

