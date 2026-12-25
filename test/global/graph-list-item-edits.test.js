import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, INotify, IListNotify, BlueList } from "../../npm/dist/blue/index.js";
import { GraphUpdater } from "../../npm/dist/blue/exposure/GraphUpdater.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { bindListMember } from "../support/listMembers.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";

let leafConstructions = 0;
class EditLeaf extends INotify
{
    value = 0;
    notices = [];
    constructor()
    {
        super();
        leafConstructions++;
    }
    _OnNotifyMember(key)
    {
        this.notices.push([key, this.value]);
        return true;
    }
}
meta.decorateField(EditLeaf, "value", type.int32);
be.define({ name: "ListEditLeaf", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
    members: [[be.ATTR, "value", be.PERSIST | be.NOTIFY]] })(EditLeaf);

class WrongLeaf extends IRoot
{
}
be.define({ name: "ListEditWrong", inherit: [IRoot] })(WrongLeaf);

class ListOwner extends INotify
{
    items = new BlueList();
    other = 0;
    notices = [];
    constructor()
    {
        super();
        bindListMember(this.items, ListOwner, "items");
    }
    _OnNotifyMember(key)
    {
        this.notices.push([key, Array.from(this.items), this.other]);
        return true;
    }
}
meta.decorateField(ListOwner, "items", type.list("ListEditLeaf"));
meta.decorateField(ListOwner, "other", type.int32);
be.define({ name: "ListEditOwner", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
    members: [[be.ATTR, "items", be.PERSIST | be.NOTIFY], [be.ATTR, "other", be.PERSIST | be.NOTIFY]] })(ListOwner);

class ArrayOwner extends INotify
{
    items = [];
    other = 0;
    notices = [];
    _OnNotifyMember(key)
    {
        this.notices.push([key, Array.from(this.items), this.other]);
        return true;
    }
}
meta.decorateField(ArrayOwner, "items", type.object.ref.array("ListEditLeaf"));
meta.decorateField(ArrayOwner, "other", type.int32);
be.define({ name: "ListEditArrayOwner", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
    members: [[be.ATTR, "items", be.PERSIST | be.NOTIFY], [be.ATTR, "other", be.PERSIST | be.NOTIFY]] })(ArrayOwner);

class Observer extends IListNotify
{
    events = [];
    OnListModified(event, key, other, item, list)
    {
        this.events.push({ event, key, other, item, items: Array.from(list) });
    }
}

function filled(Owner)
{
    const owner = new Owner(), a = new EditLeaf(), b = new EditLeaf();
    a.value = 1;
    b.value = 2;
    if (Owner === ListOwner)
    {
        assert.equal(owner.items.Append(a), true);
        assert.equal(owner.items.Append(b), true);
    }
    else owner.items.push(a, b);
    return { owner, a, b, storage: owner.items };
}

function withoutRemoval(body)
{
    const manager = blue.desMan, descriptor = Object.getOwnPropertyDescriptor(manager, "DestructItem");
    const original = manager.DestructItem, calls = [];
    manager.DestructItem = function (options)
    {
        calls.push(options);
        return original.call(this, options);
    };
    try
    {
        body();
        assert.deepEqual(calls, [], "append, in-place edits, creation and copy must not remove links");
    }
    finally
    {
        if (descriptor) Object.defineProperty(manager, "DestructItem", descriptor);
        else delete manager.DestructItem;
    }
}

for (const target of ["values", "json"])
{
    for (const [kind, Owner] of [["BlueList", ListOwner], ["object array", ArrayOwner]])
    {
        const options = { target, source: target };
        const prefix = `${target} ${kind}`;

        test(`${prefix}: no-guid item appends without replacing held identities`, () => withoutRemoval(() =>
        {
            const { owner, a, b, storage } = filled(Owner);
            assert.equal(owner.SetValues({ items: [{ _type: "ListEditLeaf", value: 3 }] }, options), true);
            assert.equal(owner.items, storage);
            assert.equal(owner.items.length, 3);
            assert.equal(owner.items[0], a);
            assert.equal(owner.items[1], b);
            assert.equal(owner.items[2].value, 3);
            assert.notEqual(owner.items[2], a);
            assert.deepEqual(owner.items[2].notices, [["value", 3]], "a created item without IInitialize hears its NOTIFY members");
        }));

        test(`${prefix}: matching guid edits in place and preserves omitted entries`, () => withoutRemoval(() =>
        {
            const { owner, a, b, storage } = filled(Owner);
            assert.equal(owner.SetValues({ items: [{ _type: "ListEditLeaf", _guid: a.GetGuid(), value: 7 }] }, options), true);
            assert.equal(owner.items, storage);
            assert.deepEqual(Array.from(owner.items), [a, b]);
            assert.equal(a.value, 7);
            assert.deepEqual(a.notices, [["value", 7]]);
            assert.deepEqual(b.notices, []);
        }));

        test(`${prefix}: unchanged matched item is a no-op with omitted entries retained`, () =>
        {
            const { owner, a, b } = filled(Owner);
            assert.equal(owner.SetValues({ items: [{ _type: "ListEditLeaf", _guid: a.GetGuid(), value: 1 }] }, options), false);
            assert.deepEqual(Array.from(owner.items), [a, b]);
            assert.deepEqual(owner.notices, []);
            assert.deepEqual(a.notices, []);
        });

        test(`${prefix}: items named in another order reorder only when every item is named`, () => withoutRemoval(() =>
        {
            const { owner, a, b, storage } = filled(Owner), c = new EditLeaf();
            if (Owner === ListOwner) assert.equal(owner.items.Append(c), true);
            else owner.items.push(c);
            const named = item => ({ _type: "ListEditLeaf", _guid: item.GetGuid(), value: item.value });
            assert.equal(owner.SetValues({ items: [named(c), named(a)] }, options), false, "a patch keeps the order");
            assert.deepEqual(Array.from(owner.items), [a, b, c]);
            assert.equal(owner.SetValues({ items: [named(c), named(a), named(b)] }, options), true);
            assert.equal(owner.items, storage);
            assert.deepEqual(Array.from(owner.items), [c, a, b]);
        }));

        test(`${prefix}: unknown guid names member and never constructs an item`, () =>
        {
            const { owner, a, b } = filled(Owner), count = leafConstructions;
            assert.throws(() => owner.SetValues({ items: [{ _type: "ListEditLeaf", _guid: -1, value: 9 }] }, options),
                error => error instanceof TypeError && /items/.test(error.message));
            assert.equal(leafConstructions, count);
            assert.deepEqual(Array.from(owner.items), [a, b]);
        });

        test(`${prefix}: empty item patch is a no-op`, () => withoutRemoval(() =>
        {
            const { owner, a, b, storage } = filled(Owner);
            assert.equal(owner.SetValues({ items: [] }, options), false);
            assert.equal(owner.items, storage);
            assert.deepEqual(Array.from(owner.items), [a, b]);
            assert.deepEqual(owner.notices, []);
        }));

        test(`${prefix}: caller input remains unchanged`, () =>
        {
            const { owner, a } = filled(Owner);
            const input = { items: [{ _type: "ListEditLeaf", _guid: a.GetGuid(), value: 8 }, { _type: "ListEditLeaf", value: 4 }] };
            const before = JSON.stringify(input);
            owner.SetValues(input, options);
            assert.equal(JSON.stringify(input), before);
        });

        test(`${prefix}: concrete item inference is retained for append`, () =>
        {
            const { owner, a, b } = filled(Owner);
            owner.SetValues({ items: [{ value: 6 }] }, options);
            assert.equal(owner.items.length, 3);
            assert.equal(owner.items[0], a);
            assert.equal(owner.items[1], b);
            assert.equal(owner.items[2].constructor, EditLeaf);
            assert.equal(owner.items[2].value, 6);
        });

        test(`${prefix}: explicit wrong admission refuses without clearing existing items`, () =>
        {
            const { owner, a, b } = filled(Owner);
            assert.equal(owner.SetValues({ items: [{ _type: "ListEditWrong" }] }, options), false);
            assert.deepEqual(Array.from(owner.items), [a, b]);
        });

        test(`${prefix}: owner notification observes append and other final write`, () =>
        {
            const { owner, a, b } = filled(Owner);
            owner.SetValues({ items: [{ _type: "ListEditLeaf", value: 3 }], other: 10 }, options);
            assert.deepEqual(owner.notices.map(row => row[0]), ["items", "other"]);
            for (const [, items, other] of owner.notices)
            {
                assert.equal(other, 10);
                assert.equal(items.length, 3);
                assert.equal(items[0], a);
                assert.equal(items[1], b);
                assert.equal(items[2].value, 3);
            }
        });

        test(`${prefix}: FromValues populates rather than treating supplied guids as held edits`, () => withoutRemoval(() =>
        {
            const updater = new GraphUpdater();
            const made = updater.FromValues({ _type: Owner === ListOwner ? "ListEditOwner" : "ListEditArrayOwner",
                items: [{ _type: "ListEditLeaf", _guid: -10, value: 5 }] }, options);
            assert.equal(made.items.length, 1);
            assert.equal(made.items[0].value, 5);
        }));

        test(`${prefix}: graph Copy preserves independent child identities and no removal routing`, () => withoutRemoval(() =>
        {
            const { owner, a, b } = filled(Owner), destination = new Owner();
            assert.equal(new GraphUpdater().CopyTo(owner, destination), destination);
            assert.equal(destination.items.length, 2);
            assert.notEqual(destination.items[0], a);
            assert.notEqual(destination.items[1], b);
            assert.deepEqual(Array.from(destination.items, item => item.value), [1, 2]);
        }));

        test(`${prefix}: Update reuse resets before FromValues and Copy`, () => withoutRemoval(() =>
        {
            const updater = new GraphUpdater(), { owner } = filled(Owner);
            updater.Update(owner, { items: [] }, options, blue.desMan);
            const made = updater.FromValues({ _type: Owner === ListOwner ? "ListEditOwner" : "ListEditArrayOwner",
                items: [{ _type: "ListEditLeaf", _guid: -20, value: 12 }] }, options);
            assert.equal(made.items.length, 1);
            assert.equal(made.items[0].value, 12);
            const destination = new Owner();
            assert.equal(updater.CopyTo(made, destination), destination);
            assert.equal(destination.items.length, 1);
            assert.notEqual(destination.items[0], made.items[0]);
            assert.equal(destination.items[0].value, 12);
        }));
    }

    test(`${target} BlueList: append retains native per-item event without unload`, () =>
    {
        const { owner, a, b } = filled(ListOwner), observer = new Observer();
        owner.items.SetNotify(observer);
        owner.SetValues({ items: [{ _type: "ListEditLeaf", value: 3 }] }, { source: target });
        assert.equal(observer.events.length, 1);
        const event = observer.events[0];
        assert.equal(event.event, BLUELISTEVENT.BELIST_INSERTED);
        assert.equal(event.key, 3, "native Append reports post-insert size");
        assert.equal(event.item, owner.items[2]);
        assert.deepEqual(event.items, [a, b, owner.items[2]]);
    });
}

// Native Append inserts before notifying; a notification exception does not undo that insertion.
for (const target of ["values", "json"])
{
    test(`${target} BlueList: throwing append observer retains insertion without final owner notice`, () => withoutRemoval(() =>
    {
        const { owner, a, b, storage } = filled(ListOwner), observer = new Observer();
        const failure = new Error("native append observer failed");
        observer.OnListModified = function (event, key, other, item, list)
        {
            Observer.prototype.OnListModified.call(this, event, key, other, item, list);
            if (event === BLUELISTEVENT.BELIST_INSERTED) throw failure;
        };
        owner.items.SetNotify(observer);
        assert.throws(() => owner.SetValues({ items: [{ _type: "ListEditLeaf", value: 3 }], other: 10 }, { source: target }),
            error => error === failure);
        assert.deepEqual(owner.notices, [], "no final parent notice after the native observer throws");
        assert.equal(owner.other, 0, "later writes have not executed");
        const inserted = observer.events.find(event => event.event === BLUELISTEVENT.BELIST_INSERTED).item;
        assert.ok(owner.items.includes(inserted), "the native insertion is not rolled back");
        assert.equal(inserted.value, 3);
        assert.equal(owner.items, storage);
        assert.deepEqual(observer.events.map(event => event.event), [BLUELISTEVENT.BELIST_INSERTED], "no unload or rebuild");
        assert.deepEqual(Array.from(owner.items), [a, b, inserted]);
        assert.equal(observer.events[0].key, 3);
    }));
}

class CreationHolder extends IRoot
{
    listOwner = null;
    arrayOwner = null;
}
meta.decorateField(CreationHolder, "listOwner", type.object.ref("ListEditOwner"));
meta.decorateField(CreationHolder, "arrayOwner", type.object.ref("ListEditArrayOwner"));
be.define({ name: "ListEditCreationHolder", inherit: [IRoot],
    members: [[be.ATTR, "listOwner", be.PERSIST], [be.ATTR, "arrayOwner", be.PERSIST]] })(CreationHolder);

for (const target of ["values", "json"])
{
    test(`${target}: nested lists created within SetValues populate supplied guids, and each new object hears its NOTIFY members`, () => withoutRemoval(() =>
    {
        const holder = new CreationHolder();
        const input = {
            listOwner: { _type: "ListEditOwner", other: 21, items: [{ _type: "ListEditLeaf", _guid: -31, value: 31 }] },
            arrayOwner: { _type: "ListEditArrayOwner", other: 22, items: [{ _type: "ListEditLeaf", _guid: -32, value: 32 }] }
        };
        const before = JSON.stringify(input);
        assert.equal(holder.SetValues(input, { source: target }), true);
        assert.equal(holder.listOwner.items.length, 1);
        assert.equal(holder.listOwner.items[0].value, 31);
        assert.equal(holder.listOwner.other, 21);
        // New objects without IInitialize hear their NOTIFY members once all are set (DictReader.cpp:157-168).
        assert.deepEqual(holder.listOwner.notices, [["items", [holder.listOwner.items[0]], 21], ["other", [holder.listOwner.items[0]], 21]]);
        assert.deepEqual(holder.listOwner.items[0].notices, [["value", 31]]);
        assert.equal(holder.arrayOwner.items.length, 1);
        assert.equal(holder.arrayOwner.items[0].value, 32);
        assert.equal(holder.arrayOwner.other, 22);
        assert.deepEqual(holder.arrayOwner.notices, [["items", [holder.arrayOwner.items[0]], 22], ["other", [holder.arrayOwner.items[0]], 22]]);
        assert.deepEqual(holder.arrayOwner.items[0].notices, [["value", 32]]);
        assert.equal(JSON.stringify(input), before);
    }));
}

class EmbeddedListContainer extends IRoot
{
    owner = new ListOwner();
}
meta.decorateField(EmbeddedListContainer, "owner", type.object.embed("ListEditOwner"));
be.define({ name: "ListEditEmbeddedContainer", inherit: [IRoot],
    members: [[be.ATTR, "owner", be.PERSIST]] })(EmbeddedListContainer);
class EmbeddedCreationHolder extends IRoot
{
    child = null;
}
meta.decorateField(EmbeddedCreationHolder, "child", type.object.ref("ListEditEmbeddedContainer"));
be.define({ name: "ListEditEmbeddedCreationHolder", inherit: [IRoot],
    members: [[be.ATTR, "child", be.PERSIST]] })(EmbeddedCreationHolder);

for (const target of ["values", "json"])
{
    test(`${target}: embedded owner inside a new object retains list population and existing notice behavior`, () =>
    {
        const holder = new EmbeddedCreationHolder();
        const input = { child: { _type: "ListEditEmbeddedContainer", owner: {
            _type: "ListEditOwner", other: 41, items: [{ _type: "ListEditLeaf", _guid: -41, value: 41 }]
        } } };
        const before = JSON.stringify(input);
        holder.SetValues(input, { target });
        assert.equal(holder.child.owner.items.length, 1);
        assert.equal(holder.child.owner.items[0].value, 41);
        assert.equal(holder.child.owner.other, 41);
        assert.deepEqual(holder.child.owner.notices.map(row => row[0]), ["items", "other"],
            "the existing embedded-object notice behavior is distinct from list population context");
        assert.deepEqual(holder.child.owner.items[0].notices, [["value", 41]], "a new item hears its NOTIFY members");
        assert.equal(JSON.stringify(input), before);
    });
}

/** An item that is not a graph root, as a character record's items (CjsCharacterAnimationOffset). */
class PlainListItem
{
    name = "";
    value = 0;
}
meta.decorateField(PlainListItem, "name", type.string);
meta.decorateField(PlainListItem, "value", type.float64);
meta.define({ name: "ListEditPlainItem", members: [
    [meta.ATTR, "name", meta.READWRITE | meta.PERSIST],
    [meta.ATTR, "value", meta.READWRITE | meta.PERSIST]
] })(PlainListItem);
class PlainListOwner extends IRoot
{
    items = [];
}
meta.decorateField(PlainListOwner, "items", type.list("ListEditPlainItem"));
be.define({ name: "ListEditPlainOwner", inherit: [IRoot],
    members: [[be.ATTR, "items", be.READWRITE | be.PERSIST]] })(PlainListOwner);

for (const target of ["values", "json"])
{
    test(`${target}: a list of items that are not graph roots round-trips by position, keeping its length and order`, () =>
    {
        const owner = new PlainListOwner();
        for (const [name, value] of [["a", 1], ["b", 2], ["c", 3]])
        {
            const item = new PlainListItem();
            item.name = name;
            item.value = value;
            owner.items.push(item);
        }
        const held = [...owner.items];
        const values = owner.GetValues({ target });
        assert.equal(values.items.some(item => Object.hasOwn(item, "_guid")), false);

        owner.SetValues(values, { target });
        assert.deepEqual(owner.items.map(item => [item.name, item.value]), [["a", 1], ["b", 2], ["c", 3]]);
        assert.ok(owner.items.every((item, i) => item === held[i]), "each held item is updated in place");
    });
}
