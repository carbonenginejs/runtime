import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { IList } from "../../npm/dist/blue/exposure/interfaces/IList.js";
import { IListNotify } from "../../npm/dist/blue/exposure/interfaces/IListNotify.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { ICopier } from "../../npm/dist/blue/exposure/interfaces/ICopier.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { type, meta } from "../../npm/dist/blue/exposure/index.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { bindListMember, listHolders } from "../support/listMembers.js";
// Composes Blue: a list or member that takes an object claims it through the desMan.
import "../../npm/dist/blue/index.js";

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

const { FALLBACK, FAILURE, SUCCESS } = ICopier.OverrideResult;
const { BELIST_UNLOADSTART, BELIST_LOADFINISHED } = BLUELISTEVENT;
const boundList = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be });

class ItemContract {}
meta.define(ItemContract, { name: "BlueListCopierItem" });

class Leaf extends IRoot
{
  value = 0;
  owner = null;
}
meta.decorateField(Leaf, "value", type.int32);
meta.decorateField(Leaf, "owner", type.rootRef("BlueListCopierHost"));
be.define({ name: "BlueListCopierLeaf", interfaces: [ ItemContract ], inherit: [ ItemContract ], members: [
    [ be.ATTR, "value", be.PERSIST ],
    [ be.ATTR, "owner", be.PERSIST ]
  ] })(Leaf);

// Its own exposure table maps ItemContract: EXPOSURE_BEGIN gives every exposed class its own table, which a JS parent does not fill.
class DerivedLeaf extends Leaf
{
  extra = 0;
}
meta.decorateField(DerivedLeaf, "extra", type.int32);
be.define({ name: "BlueListCopierDerivedLeaf", interfaces: [ ItemContract ], members: [
    [ be.ATTR, "extra", be.PERSIST ]
  ] })(DerivedLeaf);

class Host extends IRoot
{
  items = new BlueList();
  sibling = null;
  initialized = 0;

  constructor()
  {
    super();
    bindListMember(this.items, Host, "items");
  }

  Initialize()
  {
    this.initialized++;
    return true;
  }
}
meta.decorateField(Host, "items", type.list("BlueListCopierItem"));
meta.decorateField(Host, "sibling", type.rootRef("BlueListCopierItem"));
be.define({ name: "BlueListCopierHost", interfaces: [ IInitialize ], members: [
    [ be.ATTR, "items", be.PERSIST ],
    [ be.ATTR, "sibling", be.PERSIST ]
  ] })(Host);

class Observer extends IListNotify
{
  events = [];

  OnListModified(event, key, key2, value, list)
  {
    this.events.push({ event, key, key2, value, list, items: Array.from(list) });
  }
}

function MakeLeaf(value)
{
  const leaf = new Leaf();
  leaf.value = value;
  return leaf;
}

function Observe(list)
{
  const observer = new Observer();
  list.SetNotify(observer);
  return observer;
}

test("configured list copy preserves destination and observer, pre-sizes, and finishes once", () =>
{
  const source = new Host(), destination = new Host();
  const first = MakeLeaf(4), derived = new DerivedLeaf();
  derived.value = 5;
  derived.extra = 9;
  source.items.push(first, derived);
  const sourceObserver = Observe(source.items);
  const originalList = destination.items, old = MakeLeaf(-1);
  destination.items.push(old);
  const observer = Observe(destination.items), copier = new Copier();
  copier.SetCopyOverrideCallback(item =>
  {
    if (item === first)
    {
      assert.equal(destination.items, originalList);
      assert.deepEqual(Array.from(destination.items), [ null, null ]);
      assert.equal(observer.events.length, 1);
      assert.deepEqual(observer.events[0].items, [ old ]);
    }
    return { result: FALLBACK };
  }, null);
  assert.equal(copier.CopyTo(source, destination), destination);
  assert.equal(destination.items, originalList);
  const info = {};
  destination.items.GetInfo(info);
  assert.equal(info.notify, observer);
  assert.deepEqual(observer.events.map(event => event.event), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
  for (const event of observer.events)
  {
    assert.equal(event.list, originalList);
    assert.equal(event.key, 0);
    assert.equal(event.key2, 0);
    assert.equal(event.value, null);
  }
  assert.deepEqual(sourceObserver.events, []);
  assert.notEqual(destination.items[0], first);
  assert.equal(destination.items[0].value, 4);
  assert.equal(destination.items[1].constructor, DerivedLeaf);
  assert.equal(destination.items[1].extra, 9);
  assert.equal(destination.initialized, 1);
});

test("empty lists dispatch before the object-content heuristic", () =>
{
  class UnregisteredItem {}
  class EmptyHost extends IRoot { items = new BlueList(); }
  meta.decorateField(EmptyHost, "items", type.list("BlueListCopierUnregisteredItem"));
  be.define({ name: "BlueListCopierEmptyHost", members: [
    [ be.ATTR, "items", be.PERSIST ]
  ] })(EmptyHost);
  const source = new EmptyHost(), destination = new EmptyHost();
  const old = MakeLeaf(1), originalList = destination.items;
  Array.prototype.push.call(destination.items, old); // Raw storage deliberately bypasses item admission.
  const observer = Observe(destination.items);
  assert.equal(getRegisteredClassName(UnregisteredItem), null);
  assert.equal(new Copier().CopyTo(source, destination), destination);
  assert.equal(destination.items, originalList);
  assert.equal(originalList.length, 0);
  assert.deepEqual(observer.events.map(event => event.event), [ BELIST_UNLOADSTART ]);
  assert.deepEqual(observer.events[0].items, [ old ]);
  observer.events.length = 0;
  assert.equal(new Copier().CopyTo(source, destination), destination);
  assert.deepEqual(observer.events, [], "empty success sends no finish notification");
});

test("a list member's owner is notified after list completion, and an array does not replace the list", () =>
{
  class NotifiedHost extends IRoot
  {
    items = new BlueList();
    modified = [];

    constructor()
    {
      super();
      bindListMember(this.items, NotifiedHost, "items");
    }

    _OnNotifyMember(name)
    {
      assert.equal(observer.events.at(-1).event, BELIST_LOADFINISHED);
      this.modified.push([ name, this.items, this.items[0].value ]);
      return true;
    }
  }
  meta.decorateField(NotifiedHost, "items", type.list("BlueListCopierItem"));
  be.define({ name: "BlueListCopierNotifiedHost", interfaces: [ INotify ], members: [
    [ be.ATTR, "items", be.PERSIST ]
  ] })(NotifiedHost);
  const source = new NotifiedHost(), destination = new NotifiedHost(), original = destination.items;
  source.items.push(MakeLeaf(12));
  const observer = Observe(original);
  assert.equal(new Copier().CopyTo(source, destination), destination);
  assert.equal(destination.items, original);
  assert.deepEqual(destination.modified, [ [ "items", original, 12 ] ]);
  assert.deepEqual(observer.events.map(event => event.event), [ BELIST_LOADFINISHED ]);
  source.items = [];
  assert.equal(new Copier().CopyTo(source, destination), null);
  assert.equal(original[0].value, 12);
  assert.equal(destination.modified.length, 1);
});

test("explicit/plain and mismatched empty configurations cannot bypass validation", () =>
{
  class OtherList extends BlueList {}
  const other = new OtherList();
  bindListMember(other, Host, "items");
  class ReadOnlyHost extends IRoot {}
  meta.decorateField(ReadOnlyHost, "items", type.list("BlueListCopierItem", IList.LISTOPS.LIST_READONLY));
  be.define({ name: "BlueListCopierReadOnlyHost", inherit: [ IRoot ], chainTo: IRoot, members: [] })(ReadOnlyHost);
  const readOnly = new BlueList();
  bindListMember(readOnly, ReadOnlyHost, "items");
  const pairs = [
    [ boundList(ItemContract), [] ],
    [ [], boundList(ItemContract) ],
    [ boundList(ItemContract), null ],
    [ boundList(ItemContract), boundList(Leaf) ],
    [ boundList(ItemContract), other ],
    [ boundList(ItemContract), readOnly ]
  ];
  for (const [ from, to ] of pairs)
  {
    const source = new Host(), destination = new Host();
    source.items = from;
    destination.items = to;
    assert.equal(new Copier().CopyTo(source, destination), null);
    assert.equal(destination.items, to);
    assert.equal(destination.initialized, 0);
  }
});

test("nominal source custom assignment is required despite an inherited AssignTo method", () =>
{
  class ListWithoutAssignment extends BlueList {}
  be.define({ name: "BlueListCopierListWithoutAssignment", interfaces: [ IList ] })(ListWithoutAssignment);
  const source = new ListWithoutAssignment(), destination = new ListWithoutAssignment();
  bindListMember(source, Host, "items");
  bindListMember(destination, Host, "items");
  source.AssignTo = () => assert.fail("unmapped assignment must not be called");
  assert.equal(new Copier().CopyTo(source, destination), null);
  const from = new Host(), to = new Host();
  from.items = source;
  to.items = destination;
  assert.equal(new Copier().CopyTo(from, to), null);
});

test("generic root and embedded struct copies need no fabricated registered list identity", () =>
{
  const source = boundList(ItemContract), destination = boundList(ItemContract);
  source.push(MakeLeaf(8));
  assert.equal(getRegisteredConstructor("List"), null);
  assert.equal(new Copier().CopyTo(source), null, "no constructor configuration is guessed");
  assert.equal(new Copier().CopyTo(source, destination), destination);
  assert.equal(destination[0].value, 8);
  assert.notEqual(destination[0], source[0]);
  class EmbeddedHost extends IRoot { items = boundList(ItemContract); }
  meta.decorateField(EmbeddedHost, "items", type.object.embed("IList"));
  be.define({ name: "BlueListCopierEmbeddedHost", members: [
    [ be.ATTR, "items", be.PERSIST ]
  ] })(EmbeddedHost);
  const from = new EmbeddedHost(), to = new EmbeddedHost(), original = to.items;
  from.items.push(MakeLeaf(3));
  assert.equal(new Copier().CopyTo(from, to), to);
  assert.equal(to.items, original);
  assert.equal(to.items[0].value, 3);
});

test("the enclosing copy shares child identities across custom assignment and sibling fields", () =>
{
  const source = new Host(), shared = MakeLeaf(7);
  source.items.push(shared, shared);
  source.sibling = shared;
  const copy = new Copier().CopyTo(source);
  assert.notEqual(copy.items[0], shared);
  assert.equal(copy.items[0], copy.items[1]);
  assert.equal(copy.items[0], copy.sibling);
  const direct = boundList(ItemContract);
  assert.equal(new Copier().CopyTo(source.items, direct), direct);
  assert.equal(direct[0], direct[1], "a supplied list root owns one memo scope too");
});

test("registered parent cycles close only on allocated targets, retaining supplied-target semantics", () =>
{
  const source = new Host(), leaf = MakeLeaf(2);
  source.items.push(leaf);
  leaf.owner = source;
  const copy = new Copier().CopyTo(source);
  assert.equal(copy.items[0].owner, copy);
  const supplied = new Host();
  assert.equal(new Copier().CopyTo(source, supplied), supplied);
  assert.notEqual(supplied.items[0].owner, supplied);
  assert.equal(supplied.items[0].owner.items[0], supplied.items[0]);
});

test("generic list self-reference fails without fabricating allocation or mapping a supplied root", () =>
{
  const source = boundList(IList), destination = boundList(IList);
  source.push(source);
  const observer = Observe(destination);
  assert.equal(new Copier().CopyTo(source, destination), null);
  assert.equal(destination.length, 0);
  assert.deepEqual(observer.events, []);
  assert.equal(source[0], source);
});

test("item admission failure leaves only the copied prefix without finish or parent initialization", () =>
{
  const source = new Host(), destination = new Host();
  const first = MakeLeaf(1), rejected = MakeLeaf(2);
  source.items.push(first, rejected, MakeLeaf(3));
  destination.items.push(MakeLeaf(-1));
  const observer = Observe(destination.items), copier = new Copier();
  copier.SetCopyOverrideCallback(item => item === rejected
    ? { result: SUCCESS, dest: new Host() }
    : { result: FALLBACK }, null);
  assert.equal(copier.CopyTo(source, destination), null);
  assert.deepEqual(Array.from(destination.items, item => item.value), [ 1 ]);
  assert.deepEqual(observer.events.map(event => event.event), [ BELIST_UNLOADSTART ]);
  assert.equal(destination.initialized, 0);
});

for (const failure of [ "false", "throw" ])
{
  test(`a ${failure} after a copied prefix retains Carbon's unfinished copy state (CE-259)`, () =>
  {
    const source = new Host(), destination = new Host();
    const first = MakeLeaf(1), rejected = MakeLeaf(2);
    source.items.push(first, rejected);
    const copier = new Copier();
    copier.SetCopyOverrideCallback(item =>
    {
      if (item !== rejected) return { result: FALLBACK };
      if (failure === "throw") throw new Error("controlled child-copy failure");
      return { result: FAILURE };
    }, null);
    if (failure === "throw") assert.throws(() => copier.CopyTo(source, destination), /controlled child-copy failure/);
    else assert.equal(copier.CopyTo(source, destination), null);
    const partial = destination.items[0];
    assert.equal(partial.value, 1);
    assert.equal(destination.initialized, 0);
    first.value = 9;
    copier.SetCopyOverrideCallback(null, null);
    assert.equal(copier._level, failure === "throw" ? 2 : 0,
      "Carbon has no exception guard around its recursion-depth decrement");
    assert.equal(destination.items.length, failure === "throw" ? 2 : 1);
    if (failure === "throw") assert.equal(destination.items[1], null,
      "the pre-sized list has no exception rollback guarantee");
    // A fresh destination avoids reusing the interrupted list's invalid null slot.
    // The retained memo still returns the first copied object without re-copying its changed source.
    const retry = new Host();
    assert.equal(copier.CopyTo(source, retry), retry);
    assert.equal(retry.items[0], partial);
    assert.equal(retry.items[0].value, 1);
    assert.equal(retry.items[1].value, 2);
    assert.equal(retry.initialized, 1);
  });
}

test("plain list fallback copies its children into a plain array", () =>
{
  class PlainHost extends IRoot { items = []; }
  meta.decorateField(PlainHost, "items", type.list("BlueListCopierItem"));
  be.define({ name: "BlueListCopierPlainHost", members: [
    [ be.ATTR, "items", be.PERSIST ]
  ] })(PlainHost);
  const source = new PlainHost(), shared = MakeLeaf(6);
  source.items.push(shared);
  const copy = new Copier().CopyTo(source);
  assert.equal(copy.items.constructor, Array);
  assert.notEqual(copy.items[0], shared);
  assert.equal(new Copier().CopyTo(new PlainHost()).items.length, 0);
});
