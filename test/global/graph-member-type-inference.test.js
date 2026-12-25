import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../npm/dist/blue/index.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { registerClass, unregisterClass, getClassRegistration } from "../../npm/dist/blue/exposure/registry.js";

class InferenceLeaf extends IRoot
{
    value = 0;
}
meta.decorateField(InferenceLeaf, "value", type.int32);
be.define({ name: "MemberInferenceLeaf", inherit: [ IRoot ],
    members: [[ be.ATTR, "value", be.PERSIST ]] })(InferenceLeaf);

class InferenceOwner extends IRoot
{
    child = null;
    items = [];
}
meta.decorateField(InferenceOwner, "child", type.object.ref("MemberInferenceLeaf"));
meta.decorateField(InferenceOwner, "items", type.object.ref.array("MemberInferenceLeaf"));
be.define({ name: "MemberInferenceOwner", inherit: [ IRoot ],
    members: [[ be.ATTR, "child", be.PERSIST ], [ be.ATTR, "items", be.PERSIST ]] })(InferenceOwner);

class PolymorphicBase extends IRoot
{
    value = 0;
}
meta.decorateField(PolymorphicBase, "value", type.int32);
be.define({ name: "MemberInferencePolyBase", inherit: [ IRoot ],
    members: [[ be.ATTR, "value", be.PERSIST ]] })(PolymorphicBase);
class PolymorphicDerived extends PolymorphicBase
{
}
be.define({ name: "MemberInferencePolyDerived", inherit: [ PolymorphicBase ], chainTo: PolymorphicBase })(PolymorphicDerived);
class PolymorphicOwner extends IRoot
{
    child = null;
}
meta.decorateField(PolymorphicOwner, "child", type.object.ref("MemberInferencePolyBase"));
be.define({ name: "MemberInferencePolyOwner", inherit: [ IRoot ],
    members: [[ be.ATTR, "child", be.PERSIST ]] })(PolymorphicOwner);

class MemberInterface extends IRoot
{
}
be.interface("MemberInferenceInterface")(MemberInterface);
class InterfaceImplementation extends IRoot
{
    value = 0;
}
meta.decorateField(InterfaceImplementation, "value", type.int32);
be.define({ name: "MemberInferenceImplementation", inherit: [ IRoot ],
    interfaces: [ MemberInterface ], members: [[ be.ATTR, "value", be.PERSIST ]] })(InterfaceImplementation);
class InterfaceOwner extends IRoot
{
    child = null;
}
meta.decorateField(InterfaceOwner, "child", type.object.ref("MemberInferenceInterface"));
be.define({ name: "MemberInferenceInterfaceOwner", inherit: [ IRoot ],
    members: [[ be.ATTR, "child", be.PERSIST ]] })(InterfaceOwner);

class UnacceptedDerived extends InferenceLeaf
{
}
be.define({ name: "MemberInferenceUnacceptedDerived", inherit: [ InferenceLeaf ] })(UnacceptedDerived);

for (const target of [ "values", "json" ])
{
    const options = { target, source: target };

    test(`${target}: known class root needs no type`, () =>
    {
        const result = blue.classes.graph.ClassFrom(InferenceLeaf, { value: 7 }, options);
        assert.equal(result.constructor, InferenceLeaf);
        assert.equal(result.value, 7);
    });

    test(`${target}: explicit child type remains accepted`, () =>
    {
        const owner = new InferenceOwner();
        assert.equal(owner.SetValues({ child: { _type: "MemberInferenceLeaf", value: 8 } }, options), true);
        assert.equal(owner.child.constructor, InferenceLeaf);
        assert.equal(owner.child.value, 8);
    });

    test(`${target}: single concrete pointer declaration supplies omitted type`, () =>
    {
        const owner = new InferenceOwner();
        assert.equal(owner.SetValues({ child: { value: 9 } }, options), true);
        assert.equal(owner.child.constructor, InferenceLeaf);
        assert.equal(owner.child.value, 9);
    });

    test(`${target}: known root creation carries member type context`, () =>
    {
        const owner = blue.classes.graph.ClassFrom(InferenceOwner, { child: { value: 10 } }, options);
        assert.equal(owner.constructor, InferenceOwner);
        assert.equal(owner.child.constructor, InferenceLeaf);
        assert.equal(owner.child.value, 10);
    });

    test(`${target}: single concrete array item declaration supplies omitted type`, () =>
    {
        const owner = new InferenceOwner();
        owner.SetValues({ items: [{ value: 11 }] }, options);
        assert.equal(owner.items.length, 1);
        assert.equal(owner.items[0].constructor, InferenceLeaf);
        assert.equal(owner.items[0].value, 11);
    });

    test(`${target}: null pointer values stay null`, () =>
    {
        const owner = new InferenceOwner();
        assert.equal(owner.SetValues({ child: null }, options), false);
        assert.equal(owner.child, null);
    });

    test(`${target}: polymorphic omission names the member requiring a type`, () =>
    {
        const owner = new PolymorphicOwner();
        assert.throws(() => owner.SetValues({ child: { value: 12 } }, options),
            error => error instanceof TypeError && error.message.includes("child"));
        assert.equal(owner.child, null);
    });

    test(`${target}: explicit accepted subclass stays accepted`, () =>
    {
        const owner = new PolymorphicOwner();
        owner.SetValues({ child: { _type: "MemberInferencePolyDerived", value: 13 } }, options);
        assert.equal(owner.child.constructor, PolymorphicDerived);
        assert.equal(owner.child.value, 13);
    });

    test(`${target}: a registry alias does not select another factory for the declared class`, () =>
    {
        let aliasCalls = 0;
        assert.equal(registerClass({ name: "MemberInferenceLeafAlias", type: InferenceLeaf, createFn: () =>
        {
            aliasCalls++;
            throw new Error("The undeclared alias factory must not run");
        } }), true);
        try
        {
            const owner = new InferenceOwner();
            owner.SetValues({ child: { value: 14 } }, options);
            assert.equal(owner.child.constructor, InferenceLeaf);
            assert.equal(owner.child.value, 14);
            assert.equal(aliasCalls, 0);
        }
        finally
        {
            unregisterClass("MemberInferenceLeafAlias");
        }
    });

    test(`${target}: interface omission names the member even with one implementation`, () =>
    {
        const owner = new InterfaceOwner();
        assert.throws(() => owner.SetValues({ child: { value: 15 } }, options),
            error => error instanceof TypeError && error.message.includes("child"));
        assert.equal(owner.child, null);
    });

    test(`${target}: explicit interface implementation stays accepted`, () =>
    {
        const owner = new InterfaceOwner();
        owner.SetValues({ child: { _type: "MemberInferenceImplementation", value: 16 } }, options);
        assert.equal(owner.child.constructor, InterfaceImplementation);
        assert.equal(owner.child.value, 16);
    });

    test(`${target}: unaccepted JavaScript subclass does not make a member ambiguous`, () =>
    {
        const unrelated = new UnacceptedDerived();
        assert.equal(unrelated.QueryInterface(InferenceLeaf, 1), null);
        const owner = new InferenceOwner();
        owner.SetValues({ child: { value: 17 } }, options);
        assert.equal(owner.child.constructor, InferenceLeaf);
        assert.equal(owner.child.value, 17);
    });
}

class FactoryLeaf extends IRoot
{
    value = 0;
}
meta.decorateField(FactoryLeaf, "value", type.int32);
be.define({ name: "MemberInferenceFactoryLeaf", inherit: [ IRoot ],
    members: [[ be.ATTR, "value", be.PERSIST ]] })(FactoryLeaf);
class FactoryOwner extends IRoot
{
    child = null;
}
meta.decorateField(FactoryOwner, "child", type.object.ref("MemberInferenceFactoryLeaf"));
be.define({ name: "MemberInferenceFactoryOwner", inherit: [ IRoot ],
    members: [[ be.ATTR, "child", be.PERSIST ]] })(FactoryOwner);

for (const target of [ "values", "json" ])
{
    const options = { target, skipInitialize: true };
    test(`${target}: omitted concrete type reuses an existing pointer`, () =>
    {
        const owner = new InferenceOwner(), child = new InferenceLeaf();
        owner.child = child;
        owner.SetValues({ child: { value: 21 } }, options);
        assert.equal(owner.child, child);
        assert.equal(child.value, 21);
    });
    test(`${target}: omitted concrete array item type retains guid matching`, () =>
    {
        const owner = new InferenceOwner(), first = new InferenceLeaf(), second = new InferenceLeaf();
        owner.items = [ first, second ];
        owner.SetValues({ items: [ { _guid: second.GetGuid(), value: 22 }, { _guid: first.GetGuid(), value: 23 } ] }, options);
        // The values name every held item, so they also give the array's order.
        assert.equal(owner.items[0], second);
        assert.equal(owner.items[1], first);
        assert.equal(second.value, 22);
        assert.equal(first.value, 23);
    });
    test(`${target}: explicit typed caller input remains unchanged`, () =>
    {
        const input = Object.freeze({ child: Object.freeze({ _type: "MemberInferenceLeaf", value: 24 }) });
        const owner = new InferenceOwner();
        owner.SetValues(input, options);
        assert.equal(owner.child.value, 24);
        assert.deepEqual(input, { child: { _type: "MemberInferenceLeaf", value: 24 } });
    });
    test(`${target}: inferred type never mutates frozen caller input`, () =>
    {
        const input = Object.freeze({ child: Object.freeze({ value: 25 }) });
        const owner = new InferenceOwner();
        owner.SetValues(input, options);
        assert.equal(owner.child.value, 25);
        assert.deepEqual(input, { child: { value: 25 } });
    });
    test(`${target}: inferred declared factory refusal has no fallback`, () =>
    {
        const registration = getClassRegistration("MemberInferenceFactoryLeaf");
        let calls = 0;
        unregisterClass(registration.name);
        registerClass({ ...registration, createFn: () =>
        {
            calls++;
            return null;
        } });
        try
        {
            const owner = new FactoryOwner();
            assert.throws(() => owner.SetValues({ child: { value: 26 } }, options),
                error => error instanceof TypeError && error.message.includes("MemberInferenceFactoryLeaf"));
            assert.equal(calls, 1);
            assert.equal(owner.child, null);
        }
        finally
        {
            unregisterClass(registration.name);
            registerClass(registration);
        }
    });
    test(`${target}: inferred declared factory exception propagates unchanged`, () =>
    {
        const registration = getClassRegistration("MemberInferenceFactoryLeaf");
        const expected = new Error("Selected factory exception");
        let calls = 0;
        unregisterClass(registration.name);
        registerClass({ ...registration, createFn: () =>
        {
            calls++;
            throw expected;
        } });
        try
        {
            const owner = new FactoryOwner();
            assert.throws(() => owner.SetValues({ child: { value: 27 } }, options), error => error === expected);
            assert.equal(calls, 1);
            assert.equal(owner.child, null);
        }
        finally
        {
            unregisterClass(registration.name);
            registerClass(registration);
        }
    });
}
