import assert from "node:assert/strict";
import test from "node:test";
import { Copier } from "../../src/blue/exposure/Copier.js";
import { ICopierCustomAssignment } from "../../src/blue/exposure/ICopierCustomAssignment.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { BeClasses, getClassRegistration, unregisterClass } from "../../src/global/blueexposure/registry.js";

const be = CjsSchema.exposure;

function withReplacement(name, Contract, exercise)
{
    const registration = getClassRegistration(name);
    assert.equal(registration.type, Contract);
    class Replacement { static className = name; }

    try
    {
        assert.equal(unregisterClass(name), true);
        exercise();
        assert.equal(ClassInfo.registerClassInfo({ name, type: Replacement }), true);
        exercise();
    }
    finally
    {
        unregisterClass(name);
        assert.equal(ClassInfo.registerClassInfo(registration), true);
    }
}

test("raw Copier dispatches lifecycle callbacks only for their registered interface constructors", () =>
{
    assert.equal(BeClasses, null);
    class Host
    {
        value = 0;
        calls = [];
        Initialize() { this.calls.push([ "initialize", this.value ]); return true; }
        OnModified(member) { this.calls.push([ member, this.value ]); return true; }
    }
    CjsSchema.meta.decorateField(Host, "value", type.uint32);
    CjsSchema.exposure.define({ name: "CopierOwnershipLifecycle", interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Host);
    const copy = () =>
    {
        const result = new Copier().CopyTo(Object.assign(new Host(), { value: 7 }));
        assert.equal(result.value, 7);
        return result.calls;
    };

    assert.deepEqual(copy(), [ [ "initialize", 7 ] ]);
    withReplacement("IInitialize", IInitialize, () =>
    {
        assert.deepEqual(copy(), [ [ "value", 7 ] ]);
        withReplacement("INotify", INotify, () => assert.deepEqual(copy(), []));
        assert.deepEqual(copy(), [ [ "value", 7 ] ]);
    });
    assert.deepEqual(copy(), [ [ "initialize", 7 ] ]);
});

test("raw Copier runs registered custom assignment before initialization", () =>
{
    assert.equal(BeClasses, null);
    class Host
    {
        value = 0;
        calls = [];
        AssignTo(destination) { destination.calls.push([ "assign", this.value, destination.value ]); return true; }
        Initialize() { this.calls.push([ "initialize", this.value ]); return true; }
    }
    CjsSchema.meta.decorateField(Host, "value", type.uint32);
    CjsSchema.exposure.define({ name: "CopierOwnershipAssignment", interfaces: [ ICopierCustomAssignment, IInitialize ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Host);

    const copy = () => new Copier().CopyTo(Object.assign(new Host(), { value: 9 })).calls;
    const both = [ [ "assign", 9, 9 ], [ "initialize", 9 ] ];
    assert.deepEqual(copy(), both);
    withReplacement("ICopierCustomAssignment", ICopierCustomAssignment, () =>
    {
        assert.deepEqual(copy(), [ [ "initialize", 9 ] ]);
    });
    assert.deepEqual(copy(), both);
});

test("Copier retains configured list storage while IList registration changes", async () =>
{
    // BlueList loads the facade; keep that import after the raw Copier callback checks.
    const { BlueList } = await import("../../src/blue/exposure/BlueList.js");
    const { IList } = await import("../../src/blue/exposure/IList.js");
    const { IListNotify } = await import("../../src/blue/exposure/IListNotify.js");
    const { BLUELISTEVENT } = await import("../../src/global/consts/blue.js");
    const be = CjsSchema.exposure;
    const itemName = "CopierOwnershipListItem";
    class Item {}
    class OtherItem {}
    CjsSchema.exposure.define({ name: itemName })(Item);
    class Leaf { value = 0; }
    CjsSchema.meta.decorateField(Leaf, "value", type.int32);
    CjsSchema.exposure.define({ name: "CopierOwnershipListLeaf", interfaces: [ Item ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Leaf);
    class Host { items = null; }
    CjsSchema.meta.decorateField(Host, "items", type.list(itemName));
    CjsSchema.exposure.define({ name: "CopierOwnershipListHost", members: [
    [ be.ATTR, "items", be.PERSIST ]
  ] })(Host);
    class Observer extends IListNotify
    {
        calls = [];
        OnListModified(event) { this.calls.push(event); }
    }
    const leaf = value => Object.assign(new Leaf(), { value });
    const list = (value, contract = Item) =>
    {
        const items = new BlueList(contract);
        items.push(leaf(value));
        return items;
    };
    const host = items => Object.assign(new Host(), { items });
    const check = () =>
    {
        const source = host(list(7)), original = list(3), destination = host(original);
        const observer = new Observer();
        original.SetNotify(observer);
        assert.equal(new Copier().CopyTo(source, destination), destination);
        assert.equal(destination.items, original);
        assert.equal(original.length, 1);
        assert.equal(original[0].value, 7);
        assert.notEqual(original[0], source.items[0]);
        assert.deepEqual(observer.calls, [ BLUELISTEVENT.BELIST_UNLOADSTART, BLUELISTEVENT.BELIST_LOADFINISHED ]);

        for (const [ from, to ] of [
            [ list(7), list(3, OtherItem) ],
            [ list(7), [ leaf(3) ] ],
            [ [ leaf(7) ], list(3) ],
            [ list(7), null ]
        ])
        {
            const target = host(to);
            assert.equal(new Copier().CopyTo(host(from), target), null);
            assert.equal(target.items, to);
            if (to !== null) assert.deepEqual(Array.from(to, item => item.value), [ 3 ]);
        }
    };

    const registration = getClassRegistration("IList");
    assert.equal(registration.type, IList);
    check();
    assert.equal(unregisterClass("IList"), true);
    try
    {
        check();
        class Replacement {}
        assert.equal(ClassInfo.registerClassInfo({ name: "IList", type: Replacement }), true);
        check();
    }
    finally
    {
        unregisterClass("IList");
        assert.equal(ClassInfo.registerClassInfo(registration), true);
    }
    check();
});
