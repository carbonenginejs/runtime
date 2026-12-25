import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, IList, BlueList } from "../../npm/dist/blue/index.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { bindListMember, listHolders } from "../support/listMembers.js";

const boundList = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be });

class ListInferenceLeaf extends IRoot
{
    value = 0;
}
meta.decorateField(ListInferenceLeaf, "value", type.int32);
be.define({ name: "ListInferenceLeaf", inherit: [ IRoot ],
    members: [[ be.ATTR, "value", be.PERSIST ]] })(ListInferenceLeaf);

class ListInferenceOwner extends IRoot
{
    items = new BlueList();
    constructor()
    {
        super();
        bindListMember(this.items, ListInferenceOwner, "items");
    }
}
meta.decorateField(ListInferenceOwner, "items", type.list("ListInferenceLeaf"));
be.define({ name: "ListInferenceOwner", inherit: [ IRoot ],
    members: [[ be.ATTR, "items", be.PERSIST ]] })(ListInferenceOwner);

class ListInferenceEmbeddedOwner extends IRoot
{
    // The member is an embedded IList, not a list member, so the live list it holds is bound elsewhere.
    items = boundList(ListInferenceLeaf);
}
meta.decorateField(ListInferenceEmbeddedOwner, "items", type.object.embed("IList"));
be.define({ name: "ListInferenceEmbeddedOwner", inherit: [ IRoot ],
    members: [[ be.ATTR, "items", be.PERSIST ]] })(ListInferenceEmbeddedOwner);

class ListInferenceBase extends IRoot
{
    value = 0;
}
meta.decorateField(ListInferenceBase, "value", type.int32);
be.define({ name: "ListInferenceBase", inherit: [ IRoot ],
    members: [[ be.ATTR, "value", be.PERSIST ]] })(ListInferenceBase);
class ListInferenceDerived extends ListInferenceBase
{
}
be.define({ name: "ListInferenceDerived", inherit: [ ListInferenceBase ], chainTo: ListInferenceBase })(ListInferenceDerived);
class ListInferencePolymorphicOwner extends IRoot
{
    items = new BlueList();
    constructor()
    {
        super();
        bindListMember(this.items, ListInferencePolymorphicOwner, "items");
    }
}
meta.decorateField(ListInferencePolymorphicOwner, "items", type.list("ListInferenceBase"));
be.define({ name: "ListInferencePolymorphicOwner", inherit: [ IRoot ],
    members: [[ be.ATTR, "items", be.PERSIST ]] })(ListInferencePolymorphicOwner);

class ListInferenceInterface extends IRoot
{
}
be.interface("ListInferenceInterface")(ListInferenceInterface);
class ListInferenceImplementation extends IRoot
{
    value = 0;
}
meta.decorateField(ListInferenceImplementation, "value", type.int32);
be.define({ name: "ListInferenceImplementation", inherit: [ IRoot ],
    interfaces: [ ListInferenceInterface ], members: [[ be.ATTR, "value", be.PERSIST ]] })(ListInferenceImplementation);
class ListInferenceInterfaceOwner extends IRoot
{
    items = new BlueList();
    constructor()
    {
        super();
        bindListMember(this.items, ListInferenceInterfaceOwner, "items");
    }
}
meta.decorateField(ListInferenceInterfaceOwner, "items", type.list("ListInferenceInterface"));
be.define({ name: "ListInferenceInterfaceOwner", inherit: [ IRoot ],
    members: [[ be.ATTR, "items", be.PERSIST ]] })(ListInferenceInterfaceOwner);

class ListInferenceUnacceptedDerived extends ListInferenceLeaf
{
}
be.define({ name: "ListInferenceUnacceptedDerived", inherit: [ ListInferenceLeaf ] })(ListInferenceUnacceptedDerived);

for (const target of [ "values", "json" ])
{
    const options = { target, source: target, skipInitialize: true };

    test(`${target}: explicit list item type preserves live list identity`, () =>
    {
        const owner = new ListInferenceOwner(), list = owner.items;
        assert.equal(owner.SetValues({ items: [{ _type: "ListInferenceLeaf", value: 1 }] }, options), true);
        assert.equal(owner.items, list);
        assert.equal(list.length, 1);
        assert.equal(list[0].constructor, ListInferenceLeaf);
        assert.equal(list[0].value, 1);
    });

    test(`${target}: one concrete live list class supplies omitted type without CLSID`, () =>
    {
        const owner = new ListInferenceOwner(), list = owner.items;
        owner.SetValues({ items: [{ value: 2 }] }, options);
        assert.equal(owner.items, list);
        assert.equal(list.length, 1);
        assert.equal(list[0].constructor, ListInferenceLeaf);
        assert.equal(list[0].value, 2);
    });

    test(`${target}: embedded IList gets its concrete item type from the live list`, () =>
    {
        const owner = new ListInferenceEmbeddedOwner(), list = owner.items;
        owner.SetValues({ items: [{ value: 3 }] }, options);
        assert.equal(owner.items, list);
        assert.equal(list[0].constructor, ListInferenceLeaf);
        assert.equal(list[0].value, 3);
    });

    test(`${target}: embedded IList explicit-type control remains accepted`, () =>
    {
        const owner = new ListInferenceEmbeddedOwner();
        owner.SetValues({ items: [{ _type: "ListInferenceLeaf", value: 4 }] }, options);
        assert.equal(owner.items[0].constructor, ListInferenceLeaf);
        assert.equal(owner.items[0].value, 4);
    });

    test(`${target}: matching explicit list CLSID keeps exact declared factory route`, () =>
    {
        const owner = new ListInferenceOwner();
        owner.items = boundList(ListInferenceLeaf);
        owner.SetValues({ items: [{ value: 5 }] }, options);
        assert.equal(owner.items[0].constructor, ListInferenceLeaf);
        assert.equal(owner.items[0].value, 5);
    });

    test(`${target}: accepted registered subclass requires type and names owning member`, () =>
    {
        const owner = new ListInferencePolymorphicOwner();
        assert.throws(() => owner.SetValues({ items: [{ value: 6 }] }, options),
            error => error instanceof TypeError && error.message.includes("items") && error.message.includes("_type"));
        assert.equal(owner.items.length, 0);
    });

    test(`${target}: explicit accepted subclass stays accepted`, () =>
    {
        const owner = new ListInferencePolymorphicOwner();
        owner.SetValues({ items: [{ _type: "ListInferenceDerived", value: 7 }] }, options);
        assert.equal(owner.items[0].constructor, ListInferenceDerived);
        assert.equal(owner.items[0].value, 7);
    });

    test(`${target}: interface requires type even with one implementation`, () =>
    {
        const owner = new ListInferenceInterfaceOwner();
        assert.throws(() => owner.SetValues({ items: [{ value: 8 }] }, options),
            error => error instanceof TypeError && error.message.includes("items") && error.message.includes("_type"));
        assert.equal(owner.items.length, 0);
    });

    test(`${target}: explicit interface implementation stays accepted`, () =>
    {
        const owner = new ListInferenceInterfaceOwner();
        owner.SetValues({ items: [{ _type: "ListInferenceImplementation", value: 9 }] }, options);
        assert.equal(owner.items[0].constructor, ListInferenceImplementation);
        assert.equal(owner.items[0].value, 9);
    });

    test(`${target}: JavaScript subclass without accepted exposure does not make list ambiguous`, () =>
    {
        assert.equal(new ListInferenceUnacceptedDerived().QueryInterface(ListInferenceLeaf, 1), null);
        const owner = new ListInferenceOwner();
        owner.SetValues({ items: [{ value: 10 }] }, options);
        assert.equal(owner.items[0].constructor, ListInferenceLeaf);
    });

    test(`${target}: omitted type appends a concrete item while preserving held identity`, () =>
    {
        const owner = new ListInferenceOwner(), item = new ListInferenceLeaf(), list = owner.items;
        assert.equal(list.Append(item), true);
        owner.SetValues({ items: [{ value: 11 }] }, options);
        assert.equal(owner.items, list);
        assert.equal(list[0], item);
        assert.equal(item.value, 0);
        assert.equal(list.length, 2);
        assert.notEqual(list[1], item);
        assert.equal(list[1].constructor, ListInferenceLeaf);
        assert.equal(list[1].value, 11);
    });

    test(`${target}: omitted type retains existing GUID matching and input identity`, () =>
    {
        const owner = new ListInferenceOwner(), first = new ListInferenceLeaf(), second = new ListInferenceLeaf();
        owner.items.Append(first);
        owner.items.Append(second);
        const input = Object.freeze({ items: Object.freeze([
            Object.freeze({ _guid: second.GetGuid(), value: 12 }),
            Object.freeze({ _guid: first.GetGuid(), value: 13 })
        ]) });
        owner.SetValues(input, options);
        // The values name every held item, so they also give the list's order.
        assert.equal(owner.items[0], second);
        assert.equal(owner.items[1], first);
        assert.equal(second.value, 12);
        assert.equal(first.value, 13);
        assert.deepEqual(Object.keys(input.items[0]), [ "_guid", "value" ]);
    });

    for (const explicit of [ true, false ])
    {
        test(`${target}: ${explicit ? "explicit" : "inferred"} list creation does not mutate caller input`, () =>
        {
            const item = explicit ? { _type: "ListInferenceLeaf", value: 14 } : { value: 14 };
            const input = Object.freeze({ items: Object.freeze([ Object.freeze(item) ]) });
            const original = JSON.stringify(input), owner = new ListInferenceOwner();
            owner.SetValues(input, options);
            assert.equal(owner.items[0].value, 14);
            assert.equal(JSON.stringify(input), original);
        });
    }
}

for (const target of [ "values", "json" ])
{
    const options = { target, source: target, skipInitialize: true };

    test(`${target}: live interface requires type despite a concrete owning row`, () =>
    {
        const owner = new ListInferenceOwner();
        owner.items = boundList(ListInferenceInterface);
        assert.equal(owner.items.Append(new ListInferenceImplementation()), true);
        owner.items.Remove(-1);
        assert.throws(() => owner.SetValues({ items: [{ value: 31 }] }, options),
            error => error instanceof TypeError && error.message.includes("items") && error.message.includes("_type"));
        assert.equal(owner.items.length, 0);
    });

    test(`${target}: a held list of another type admits only what its member's type admits`, () =>
    {
        // Carbon's list is the member, so its admission is the member's type (QueryThisInterface).
        const owner = new ListInferenceOwner();
        owner.items = boundList(ListInferenceInterface);
        assert.equal(owner.SetValues({ items: [{ _type: "ListInferenceImplementation", value: 32 }] }, options), false);
        assert.equal(owner.items.length, 0);
    });

    test(`${target}: a held list's own type does not admit what its member's type refuses`, () =>
    {
        const owner = new ListInferenceInterfaceOwner();
        owner.items = boundList(ListInferenceLeaf);
        assert.equal(owner.items.Append(new ListInferenceLeaf()), true);
        owner.items.Remove(-1);
        assert.equal(owner.SetValues({ items: [{ value: 33 }] }, options), false);
        assert.equal(owner.items.length, 0);
    });

}
