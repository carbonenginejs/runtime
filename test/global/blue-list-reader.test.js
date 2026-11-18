import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { CjsSchema } from "../../src/blue/schema/index.js";
import { BlueList } from "../../src/blue/exposure/BlueList.js";
import { IList } from "../../src/blue/exposure/IList.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { IListNotify } from "../../src/blue/exposure/IListNotify.js";
import { DictReader, CreateAnchorTable } from "../../src/blue/formats/graph/DictReader.js";
import { BLUELISTEVENT } from "../../src/global/consts/blue.js";
import { ReadValues } from "../../src/blue/values.js";

/** Carbon-stamped legacy decorators; #schema no longer exports them. */
const blue = CjsSchema.be;

const { BELIST_UNLOADSTART, BELIST_LOADFINISHED } = BLUELISTEVENT;
const itemName = "BlueListReaderItem";

class Item { value = 0; }
CjsSchema.define(Item, { name: itemName, fields: { value: { type: { kind: "int32" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } } } });
blue.interface()(Item);

class WrongItem extends Item {}
// No chain: it is not an Item to the list. It maps value itself, as Carbon's table would have to.
CjsSchema.define(WrongItem, { name: "BlueListReaderWrongItem", fields: { value: { type: { kind: "int32" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } } } });
blue.interface()(WrongItem);

class Owner
{
  items = new BlueList(Item, { className: itemName, listOps: IList.LISTOPS.LIST_READONLY });
  target = null;
  ordinary = [];
  numbers = [];
}
CjsSchema.define(Owner, { name: "BlueListReaderOwner", fields: {
  items: { type: { kind: "list", itemType: itemName }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } },
  target: { type: { kind: "rootRef", className: itemName }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } },
  ordinary: { type: { kind: "list", itemType: itemName }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } },
  numbers: { type: { kind: "array", itemType: "int32" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
} });

class Observer extends IListNotify
{
  events = [];
  OnListModified(event, key, key2, value, list)
  {
    const info = {};
    list.GetInfo(info);
    this.events.push({ event, key, key2, value, list, items: Array.from(list), observer: info.notify });
  }
}

function MakeItem(value)
{
  const item = new Item();
  item.value = value;
  return item;
}

function Setup(old = [ MakeItem(9) ])
{
  const owner = new Owner(), observer = new Observer();
  owner.items.push(...old);
  owner.items.SetNotify(observer);
  return { owner, observer, list: owner.items };
}

function Info(list)
{
  const info = {};
  list.GetInfo(info);
  return info;
}

function Events(observer)
{
  return observer.events.map(entry => entry.event);
}

class LiveOwner extends Owner
{
  events = [];
  OnListModified(event, key, key2, value, list)
  {
    this.events.push({ event, key, value, items: [...list] });
  }
}
CjsSchema.define(LiveOwner, { name: "BlueListReaderLiveOwner" });
blue.interface(IListNotify)(LiveOwner); blue.chainTo(Owner)(LiveOwner);

test("ordinary live lists publish resolved members progressively through the mapped owner", () =>
{
  const owner = new LiveOwner(), old = MakeItem(9);
  owner.ordinary.push(old);
  const list = owner.ordinary;
  new DictReader().ReadInto(owner, {
    ordinary: [ { _ref: "later" }, null, { value: 2 } ],
    target: { _id: "later", value: 1 }
  });
  assert.equal(owner.ordinary, list);
  assert.deepEqual(owner.events.map(entry => entry.event), [ BELIST_UNLOADSTART, BLUELISTEVENT.BELIST_INSERTED, BLUELISTEVENT.BELIST_INSERTED ]);
  assert.deepEqual(owner.events[0].items, [ old ]);
  assert.deepEqual(owner.events[1].items, [ owner.target ]);
  assert.equal(owner.events[1].key, 1);
  assert.deepEqual(owner.events[2].items, list);
  assert.equal(list[1], null);
});

test("ordinary pending edits are superseded and unresolved reads never publish", () =>
{
  const owner = new LiveOwner(), old = MakeItem(9), context = CreateAnchorTable();
  owner.ordinary.push(old);
  new DictReader({ importContext: context }).ReadInto(owner, { ordinary: [ { _ref: "later" } ] });
  new DictReader({ importContext: context }).ReadInto(owner, { ordinary: [ { value: 2 } ] });
  context.register("later", MakeItem(1));
  context.finalize();
  context.initializeCreated();
  assert.equal(owner.ordinary[0].value, 2);
  assert.equal(owner.events.length, 2);
  const current = owner.ordinary[0];
  owner.events.length = 0;
  assert.throws(() => new DictReader().ReadInto(owner, { ordinary: [ { _ref: "missing" } ] }), /Unresolved/u);
  assert.deepEqual(owner.ordinary, [ current ]);
  assert.deepEqual(owner.events, []);
});

test("creation and an unexposed lookalike do not receive live-edit callbacks", () =>
{
  const created = new DictReader().CreateObject({ _type: "BlueListReaderLiveOwner", ordinary: [ { value: 1 } ] });
  assert.deepEqual(created.events, []);
  const owner = new Owner();
  owner.OnListModified = () => { assert.fail("interface exposure is required"); };
  new DictReader().ReadInto(owner, { ordinary: [ { value: 2 } ] });
  assert.equal(owner.ordinary[0].value, 2);
});

test("forward references replacing null report changed and nullable replacement unloads", () =>
{
  const owner = new LiveOwner();
  owner.ordinary.push(null);
  const changed = new DictReader().ReadInto(owner, {
    ordinary: [ { _ref: "later" } ], target: { _id: "later", value: 1 }
  });
  assert.ok(changed.has("ordinary"));
  assert.equal(owner.ordinary[0], owner.target);
  const old = owner.ordinary;
  owner.events.length = 0;
  new DictReader().ReadInto(owner, { ordinary: null });
  assert.equal(owner.ordinary, null);
  assert.deepEqual(old, []);
  assert.deepEqual(owner.events.map(entry => entry.event), [ BELIST_UNLOADSTART ]);
  assert.deepEqual(owner.events[0].items, [ owner.target ]);
});

test("reentrant replacement supersedes an older refill during its callback", () =>
{
  const owner = new LiveOwner();
  owner.ordinary.push(MakeItem(0));
  let replaced = false;
  owner.OnListModified = event =>
  {
    if (event === BELIST_UNLOADSTART && !replaced)
    {
      replaced = true;
      new DictReader().ReadInto(owner, { ordinary: [ { value: 2 } ] });
    }
  };
  new DictReader().ReadInto(owner, { ordinary: [ { value: 1 } ] });
  assert.deepEqual(owner.ordinary.map(item => item.value), [ 2 ]);
});

test("shared-context values notifications observe completed live lists", () =>
{
  class NotifiedOwner extends LiveOwner {}
  CjsSchema.define(NotifiedOwner, { name: "BlueListReaderNotifiedOwner", fields: {
    ordinary: { type: { kind: "list", itemType: itemName }, exposure: { macro: "MAP_ATTRIBUTE", flags: 20 }, edit: { persist: true, notify: true } }
  } });
  blue.interface(IListNotify)(NotifiedOwner); blue.interface(INotify)(NotifiedOwner); blue.chainTo(LiveOwner)(NotifiedOwner);
  const owner = new NotifiedOwner(), context = CreateAnchorTable(), seen = [];
  owner.ordinary.push(MakeItem(0));
  owner.OnModified = () => { seen.push(owner.ordinary.map(item => item.value)); return true; };
  assert.equal(ReadValues(owner, { ordinary: [ { value: 2 } ] }, { importContext: context, returnBoolean: true }), true);
  assert.deepEqual(seen, []);
  context.finalize();
  context.initializeCreated();
  assert.deepEqual(seen, [[2]]);
});

test("empty interface-typed refills detach objects even without a registered item class", () =>
{
  class InterfaceOwner extends LiveOwner {}
  CjsSchema.define(InterfaceOwner, { name: "BlueListReaderInterfaceOwner", fields: {
    ordinary: { type: { kind: "list", itemType: "UnregisteredListItemInterface" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
  } });
  blue.interface(IListNotify)(InterfaceOwner); blue.chainTo(LiveOwner)(InterfaceOwner);
  const owner = new InterfaceOwner(), child = MakeItem(1);
  owner.ordinary.push(child);
  const list = owner.ordinary;
  new DictReader().ReadInto(owner, { ordinary: [] });
  assert.equal(owner.ordinary, list);
  assert.deepEqual(list, []);
  assert.deepEqual(owner.events.map(entry => entry.event), [ BELIST_UNLOADSTART ]);
});

test("nullable value arrays do not receive object membership callbacks", () =>
{
  const owner = new LiveOwner();
  owner.numbers = [1, 2];
  new DictReader().ReadInto(owner, { numbers: null });
  assert.equal(owner.numbers, null);
  assert.deepEqual(owner.events, []);
});

test("mapped IList preserves its destination/configuration and native observer-visible load states", () =>
{
  const { owner, list, observer } = Setup();
  const old = list[0], calls = [];
  const append = list.Append;
  list.Append = function(item)
  {
    assert.equal(Info(this).notify, null, "Append sees the muted observer");
    calls.push(item);
    return append.call(this, item);
  };
  const changed = new DictReader().ReadInto(owner, { items: [ { value: 1 }, { value: 2 } ] });
  assert.deepEqual([...changed], [ "items" ]);
  assert.equal(owner.items, list);
  assert.deepEqual(list.map(item => item.value), [ 1, 2 ]);
  assert.deepEqual(calls, Array.from(list));
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
  assert.deepEqual(observer.events[0].items, [ old ]);
  assert.deepEqual(observer.events[1].items, Array.from(list));
  for (const event of observer.events)
  {
    assert.equal(event.list, list);
    assert.equal(event.observer, observer);
    assert.deepEqual([ event.key, event.key2, event.value ], [ 0, 0, null ]);
  }
  assert.deepEqual(Info(list), { iid: Item, clsid: itemName, listOps: 7, notify: observer });
});

test("observer capture occurs after clear and before muting", () =>
{
  const { owner, list, observer } = Setup();
  const replacement = new Observer();
  const notify = observer.OnListModified;
  observer.OnListModified = function(...args)
  {
    notify.apply(this, args);
    assert.deepEqual(Array.from(list), this.events[0].items);
    list.SetNotify(replacement);
  };
  new DictReader().ReadInto(owner, { items: [ { value: 1 } ] });
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
  assert.deepEqual(Events(replacement), [ BELIST_LOADFINISHED ]);
  assert.equal(Info(list).notify, replacement);
});

test("composition without an exact IList mapping retains the ordinary array path", () =>
{
  class UnexposedList extends BlueList { static className = "ReaderUnexposedList"; }
  blue.interface()(UnexposedList);
  const { owner, observer } = Setup();
  const list = new UnexposedList(Item, { className: itemName });
  list.SetNotify(observer);
  owner.items = list;
  assert.equal(CjsGraph.cast(list, IList), list);
  new DictReader().ReadInto(owner, { items: [ null, { value: 2 } ] });
  assert.equal(owner.items, list);
  assert.equal(list[0], null);
  assert.equal(list[1].value, 2);
  assert.deepEqual(Events(observer), []);
});

test("empty loads complete even when no unload or content change occurs", () =>
{
  const { owner, list, observer } = Setup([]);
  assert.equal(new DictReader().ReadInto(owner, { items: [] }).size, 0);
  assert.deepEqual(Events(observer), [ BELIST_LOADFINISHED ]);
  assert.deepEqual(observer.events[0].items, []);
  assert.equal(owner.items, list);
});

test("native Append rejection skips wrong nominal exposure and continues to completion", () =>
{
  const { owner, list, observer } = Setup();
  const wrong = new WrongItem();
  assert.equal(CjsGraph.cast(wrong, Item), wrong, "ordinary inheritance is insufficient admission");
  new DictReader().ReadInto(owner, { items: [ wrong, { value: 3 }, { _type: "BlueListReaderWrongItem", value: 4 } ] });
  assert.deepEqual(list.map(item => item.value), [ 3 ]);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
  observer.events.length = 0;
  new DictReader().ReadInto(owner, { items: [ wrong ] });
  assert.equal(list.length, 0);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
});

test("non-list inputs fail before clearing, while null/scalar items retain the accepted prefix", () =>
{
  for (const source of [ null, undefined, {}, 3 ])
  {
    const { owner, list, observer } = Setup();
    const old = list[0];
    assert.throws(() => new DictReader().ReadInto(owner, { items: source }), /Expected a list/u);
    assert.deepEqual(Array.from(list), [ old ]);
    assert.equal(Info(list).notify, observer);
    assert.deepEqual(Events(observer), []);
  }
  for (const bad of [ null, undefined, 2, [] ])
  {
    const { owner, list, observer } = Setup();
    assert.throws(() => new DictReader().ReadInto(owner, { items: [ { value: 1 }, bad, { value: 2 } ] }), /items \[1\].*\n.*Expected a dictionary/us);
    assert.deepEqual(list.map(item => item.value), [ 1 ]);
    assert.equal(Info(list).notify, observer);
    assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
  }
});

test("backward and repeated references retain live object identities", () =>
{
  const { owner, list, observer } = Setup();
  const live = MakeItem(5);
  new DictReader().ReadInto(owner, { target: { _id: "back", value: 1 }, items: [ { _ref: "back" }, live, { _ref: "back" } ] });
  assert.deepEqual(Array.from(list), [ owner.target, live, owner.target ]);
  assert.equal(list[0], list[2]);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
});

test("forward/shared references append in source order without null placeholders", () =>
{
  const { owner, list, observer } = Setup();
  const append = list.Append, appended = [];
  list.Append = function(item)
  {
    assert.ok(item);
    assert.equal(Info(this).notify, null);
    appended.push(item);
    return append.call(this, item);
  };
  new DictReader().ReadInto(owner, {
    items: [ { _ref: "later" }, { _id: "inner", value: 2 }, { _ref: "later" }, { _ref: "inner" } ],
    target: { _id: "later", value: 1 }
  });
  assert.deepEqual(list.map(item => item.value), [ 1, 2, 1, 2 ]);
  assert.equal(list[0], owner.target);
  assert.equal(list[0], list[2]);
  assert.equal(list[1], list[3]);
  assert.deepEqual(appended, Array.from(list));
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
  assert.deepEqual(observer.events[1].items, Array.from(list));
});

test("external anchor finalization can finish an accepted forward reference across reader calls", () =>
{
  const anchors = CreateAnchorTable(), reader = new DictReader({ importContext: anchors });
  const { owner, list, observer } = Setup();
  reader.ReadInto(owner, { items: [ { _ref: "later" }, { value: 2 } ] });
  assert.deepEqual(Array.from(list), []);
  assert.equal(Info(list).notify, observer);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
  reader.ReadInto(owner, { target: { _id: "later", value: 1 } });
  assert.deepEqual(Array.from(list), [], "registration alone does not prematurely finalize the batch");
  anchors.finalize();
  assert.deepEqual(Array.from(list), [ owner.target, list[1] ]);
  assert.equal(list[1].value, 2);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
});

test("unresolved references do not append a deferred partial batch or announce completion", () =>
{
  const { owner, list, observer } = Setup();
  assert.throws(() => new DictReader().ReadInto(owner, {
    items: [ { value: 1 }, { _ref: "found" }, { _ref: "missing" } ],
    target: { _id: "found", value: 2 }
  }), /Unresolved _ref ids/u);
  assert.deepEqual(list.map(item => item.value), [ 1 ]);
  assert.equal(Info(list).notify, observer);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
});

test("a later read supersedes the same list's pending population across either reader identity", () =>
{
  for (const separateReader of [ false, true ])
  {
    const anchors = CreateAnchorTable(), reader = new DictReader({ importContext: anchors });
    const { owner, list, observer } = Setup();
    reader.ReadInto(owner, { items: [ { _ref: "late" } ] });
    const nextReader = separateReader ? new DictReader({ importContext: anchors }) : reader;
    nextReader.ReadInto(owner, { items: [ { value: 9 } ] });
    anchors.register("late", MakeItem(1));
    anchors.finalize();
    assert.deepEqual(list.map(item => item.value), [ 9 ]);
    assert.equal(owner.items, list);
    assert.equal(Info(list).notify, observer);
    assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
  }
});

test("a new population cancels only its destination and leaves another list's references active", () =>
{
  const anchors = CreateAnchorTable(), reader = new DictReader({ importContext: anchors });
  const first = Setup(), second = Setup();
  reader.ReadInto(first.owner, { items: [ { _ref: "first" } ] });
  reader.ReadInto(second.owner, { items: [ { _ref: "second" } ] });
  reader.ReadInto(first.owner, { items: [ { value: 9 } ] });
  anchors.register("first", MakeItem(1));
  const other = MakeItem(2);
  anchors.register("second", other);
  anchors.finalize();
  assert.deepEqual(first.list.map(item => item.value), [ 9 ]);
  assert.deepEqual(Array.from(second.list), [ other ]);
  assert.deepEqual(Events(first.observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
  assert.deepEqual(Events(second.observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
});

test("two declared fields addressing the same IList supersede its earlier pending population", () =>
{
  const observer = new Observer();
  class AliasedOwner extends Owner
  {
    replacement = this.items;
    constructor()
    {
      super();
      this.items.SetNotify(observer);
    }
  }
  CjsSchema.define(AliasedOwner, { name: "BlueListReaderAliasedOwner", fields: {
    replacement: { type: { kind: "list", itemType: itemName }, exposure: { macro: "MAP_ATTRIBUTE", flags: 16 }, edit: { persist: true } }
  } });
  CjsSchema.meta.exposureChainTo(Owner)(AliasedOwner);
  const owner = new DictReader().CreateObject({
    _type: "BlueListReaderAliasedOwner",
    items: [ { _ref: "late" } ],
    replacement: [ { value: 9 } ],
    target: { _id: "late", value: 1 }
  });
  assert.equal(owner.items, owner.replacement);
  assert.deepEqual(owner.items.map(item => item.value), [ 9 ]);
  assert.equal(Info(owner.items).notify, observer);
  assert.deepEqual(Events(observer), [ BELIST_LOADFINISHED ]);
});

test("a later unrelated member error cancels stale deferred list callbacks", () =>
{
  const anchors = CreateAnchorTable(), reader = new DictReader({ importContext: anchors, strict: true });
  const { owner, list, observer } = Setup();
  assert.throws(() => reader.ReadInto(owner, { items: [ { value: 1 }, { _ref: "late" } ], unknown: 1 }), /Invalid attribute/u);
  anchors.register("late", MakeItem(2));
  anchors.finalize();
  assert.deepEqual(list.map(item => item.value), [ 1 ]);
  assert.equal(Info(list).notify, observer);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
});

test("owned finalization failure suppresses deferred list completion even after its own refs resolve", () =>
{
  const { owner, list, observer } = Setup();
  assert.throws(() => new DictReader().ReadInto(owner, {
    items: [ { _ref: "found" }, { _id: "found", value: 1 } ],
    target: { _ref: "unrelatedMissing" }
  }), /Unresolved _ref ids/u);
  assert.equal(list.length, 2, "resolved contents are retained without a rollback claim");
  assert.equal(list[0], list[1]);
  assert.equal(Info(list).notify, observer);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
});

test("CreateObject failure also cancels this reader's deferred list writes", () =>
{
  const anchors = CreateAnchorTable(), observer = new Observer();
  let captured;
  class CapturedOwner extends Owner
  {
    constructor()
    {
      super();
      captured = this;
      this.items.push(MakeItem(9));
      this.items.SetNotify(observer);
    }
  }
  CjsSchema.define(CapturedOwner, { name: "BlueListReaderCapturedOwner" });
  CjsSchema.meta.exposureChainTo(Owner)(CapturedOwner);
  const reader = new DictReader({ importContext: anchors, strict: true });
  assert.throws(() => reader.CreateObject({ _type: "BlueListReaderCapturedOwner", items: [ { value: 1 }, { _ref: "late" } ], unknown: 1 }), /Invalid attribute/u);
  anchors.register("late", MakeItem(2));
  anchors.finalize();
  assert.deepEqual(captured.items.map(item => item.value), [ 1 ]);
  assert.equal(Info(captured.items).notify, observer);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
});

test("existing explicit factory dispatch retains options and sees the muted destination", () =>
{
  const { owner, list, observer } = Setup();
  const anchors = CreateAnchorTable(), token = {};
  let made;
  class FactoryItem
  {
    static from(values, options)
    {
      assert.equal(options.importContext, anchors);
      assert.equal(options.token, token);
      assert.equal(Info(list).notify, null);
      assert.deepEqual(Array.from(list), []);
      made = MakeItem(values.value);
      return made;
    }
  }
  CjsSchema.define(FactoryItem, { name: "BlueListReaderExplicitFactory" });
  new DictReader({ importContext: anchors, token }).ReadInto(owner, { items: [ { _type: "BlueListReaderExplicitFactory", value: 7 } ] });
  assert.equal(list[0], made);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
});

test("unknown classes and explicit factory errors restore observers and cancel pending writes", () =>
{
  const failure = new Error("reader factory failure");
  class FactoryItem
  {
    static from() { throw failure; }
  }
  CjsSchema.define(FactoryItem, { name: "BlueListReaderFactoryFailure" });
  for (const bad of [ { _type: "BlueListReaderUnknownClass" }, { _type: "BlueListReaderFactoryFailure" } ])
  {
    const anchors = CreateAnchorTable(), reader = new DictReader({ importContext: anchors });
    const { owner, list, observer } = Setup();
    assert.throws(() => reader.ReadInto(owner, { items: [ { value: 1 }, { _ref: "late" }, bad ] }),
      error => bad._type === "BlueListReaderFactoryFailure" ? error === failure : /not found in the Blue class registry/u.test(error.message));
    anchors.register("late", MakeItem(2));
    anchors.finalize();
    assert.deepEqual(list.map(item => item.value), [ 1 ]);
    assert.equal(Info(list).notify, observer);
    assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
  }
});

test("a deferred Append exception preserves its prefix and deactivates remaining callbacks", () =>
{
  const anchors = CreateAnchorTable(), reader = new DictReader({ importContext: anchors });
  const { owner, list, observer } = Setup();
  const append = list.Append, failure = new Error("append failure");
  let calls = 0;
  list.Append = function(item)
  {
    if (++calls === 2) throw failure;
    return append.call(this, item);
  };
  reader.ReadInto(owner, { items: [ { _ref: "one" }, { _ref: "two" }, { _ref: "three" } ] });
  anchors.register("one", MakeItem(1));
  anchors.register("two", MakeItem(2));
  anchors.register("three", MakeItem(3));
  assert.throws(() => anchors.finalize(), error => error === failure);
  anchors.finalize();
  assert.equal(calls, 2);
  assert.deepEqual(list.map(item => item.value), [ 1 ]);
  assert.equal(Info(list).notify, observer);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
});

test("a mapped list supplied as its own input retains items through the clear", () =>
{
  const { owner, list, observer } = Setup([ MakeItem(1), MakeItem(2) ]);
  const before = Array.from(list);
  assert.equal(new DictReader().ReadInto(owner, { items: list }).size, 0);
  assert.equal(owner.items, list);
  assert.deepEqual(Array.from(list), before);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
});

test("ordinary object and value arrays retain their existing null/reference behavior", () =>
{
  const owner = new Owner(), ordinary = owner.ordinary;
  new DictReader().ReadInto(owner, { ordinary: [ null, { _ref: "later" }, { value: 3 } ], numbers: [ 1, 2 ], target: { _id: "later", value: 4 } });
  assert.equal(owner.ordinary, ordinary);
  assert.equal(ordinary[0], null);
  assert.equal(ordinary[1], owner.target);
  assert.equal(ordinary[2].value, 3);
  assert.deepEqual(owner.numbers, [ 1, 2 ]);
  new DictReader().ReadInto(owner, { ordinary: null, numbers: null });
  assert.equal(owner.ordinary, null);
  assert.equal(owner.numbers, null);
});

test("standalone dictionary list admission follows canonical IList registration in an isolated process", () =>
{
  const readerURL = new URL("../../src/blue/formats/graph/DictReader.js", import.meta.url).href;
  const schemaURL = new URL("../../src/blue/schema/index.js", import.meta.url).href;
  const listURL = new URL("../../src/blue/exposure/IList.js", import.meta.url).href;
  const classesURL = new URL("../../src/blue/exposure/BlueClasses.js", import.meta.url).href;
  const probe = spawnSync(process.execPath, [ "--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { registerHooks } from "node:module";
    registerHooks({ load(url, context, nextLoad) {
      if (/\\/(?:src|dist)\\/(?:audio|character|trinity|trinityal|sof|input|core|tools)\\//.test(url)
        || /\\/(?:src|dist)\\/blue\\/blue\\.js$/.test(url)) throw new Error("Unexpected engine import: " + url);
      return nextLoad(url, context);
    } });
    for (const name of ["fetch", "setTimeout", "setInterval", "requestAnimationFrame"])
      globalThis[name] = () => { throw new Error("Unexpected startup: " + name); };
    const { DictReader } = await import(process.argv[1]);
    const { CjsSchema, type } = await import(process.argv[2]);
    const { IList } = await import(process.argv[3]);
    const be = CjsSchema.exposure;
    class Item { value = 0; }
    CjsSchema.decorateField(Item, "value", be.mapAttribute(be.READWRITE | be.PERSIST), type.int32);
    be.define("DictListAdmissionItem")(Item);
    class Storage
    {
      items = [];
      calls = [];
      GetSize() { return this.items.length; }
      GetAt(index) { return this.items[index]; }
      Remove(key) { assert.equal(key, -1); this.calls.push("remove"); this.items.length = 0; }
      GetInfo(info) { info.notify = { OnListModified: () => this.calls.push("finished") }; }
      SetNotify(value) { this.calls.push(value === null ? "silence" : "restore"); }
      Append(value) { this.calls.push("append"); this.items.push(value); }
    }
    CjsSchema.be.interface(IList)(Storage);
    be.define("DictListAdmissionStorage")(Storage);
    class Chained extends Storage {}
    CjsSchema.be.chainTo(Storage)(Chained);
    be.define("DictListAdmissionChained")(Chained);
    class Omitted extends Storage {}
    be.define("DictListAdmissionOmitted")(Omitted);
    function ownerClass(name, create)
    {
      class Owner { items = create(); }
      CjsSchema.decorateField(Owner, "items", be.mapAttribute(be.READWRITE | be.PERSIST), type.list("DictListAdmissionItem"));
      be.define(name)(Owner);
      return Owner;
    }
    const MappedOwner = ownerClass("DictListAdmissionMappedOwner", () => new Storage());
    const ChainedOwner = ownerClass("DictListAdmissionChainedOwner", () => new Chained());
    const OmittedOwner = ownerClass("DictListAdmissionOmittedOwner", () => new Omitted());
    const ArrayOwner = ownerClass("DictListAdmissionArrayOwner", () => []);
    function checkList(Owner, declarations)
    {
      const owner = new Owner(), held = owner.items;
      new DictReader({ declarations }).ReadInto(owner, { items: [{value: 7}] });
      assert.equal(owner.items, held);
      assert.deepEqual(held.calls, ["remove", "silence", "append", "restore", "finished"]);
      assert.equal(held.items.length, 1);
      assert.ok(held.items[0] instanceof Item);
      assert.equal(held.items[0].value, 7);
    }
    function checkArray(declarations)
    {
      const owner = new ArrayOwner(), held = owner.items;
      new DictReader({ declarations }).ReadInto(owner, { items: [null, {value: 8}] });
      assert.equal(owner.items, held);
      assert.equal(held.length, 2);
      assert.equal(held[0], null);
      assert.ok(held[1] instanceof Item);
      assert.equal(held[1].value, 8);
    }
    function checkFallback(Owner, declarations)
    {
      const owner = new Owner(), held = owner.items;
      new DictReader({ declarations }).ReadInto(owner, { items: [] });
      assert.deepEqual(held.calls, []);
      assert.deepEqual(owner.items, []);
      assert.notEqual(owner.items, held);
    }
    // The first admitted reads must work before the test explicitly imports the service.
    for (const declarations of [false, true])
    {
      checkList(MappedOwner, declarations);
      checkList(ChainedOwner, declarations);
      checkArray(declarations);
      checkFallback(OmittedOwner, declarations);
    }
    const { BlueClasses } = await import(process.argv[4]);
    const classes = new BlueClasses();
    const registration = classes.GetClassRegistration("IList");
    assert.ok(registration);
    try
    {
      classes.UnregisterClasses([{ name: "IList" }]);
      assert.equal(classes.QueryThisInterface(new Storage(), IList, Storage, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
      for (const declarations of [false, true])
      {
        checkFallback(MappedOwner, declarations);
        checkFallback(ChainedOwner, declarations);
        checkArray(declarations);
      }
    }
    finally
    {
      classes.RegisterClasses([registration]);
    }
    for (const declarations of [false, true])
    {
      checkList(MappedOwner, declarations);
      checkList(ChainedOwner, declarations);
    }
  `, readerURL, schemaURL, listURL, classesURL ], { encoding: "utf8", timeout: 15000 });
  assert.equal(probe.status, 0, probe.error?.message ?? (probe.stderr || probe.stdout));
});

test("ordinary-array live owner notifications use canonical IListNotify admission in an isolated process", () =>
{
  const readerURL = new URL("../../src/blue/formats/graph/DictReader.js", import.meta.url).href;
  const schemaURL = new URL("../../src/blue/schema/index.js", import.meta.url).href;
  const notifyURL = new URL("../../src/blue/exposure/IListNotify.js", import.meta.url).href;
  const classesURL = new URL("../../src/blue/exposure/BlueClasses.js", import.meta.url).href;
  const constantsURL = new URL("../../src/global/consts/blue.js", import.meta.url).href;
  const probe = spawnSync(process.execPath, [ "--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    const { DictReader } = await import(process.argv[1]);
    const { CjsSchema, type } = await import(process.argv[2]);
    const { IListNotify } = await import(process.argv[3]);
    const { BlueClasses } = await import(process.argv[4]);
    const { BLUELISTEVENT } = await import(process.argv[5]);
    const { BELIST_UNLOADSTART, BELIST_INSERTED } = BLUELISTEVENT;
    const be = CjsSchema.exposure;
    class Item { value = 0; }
    CjsSchema.decorateField(Item, "value", be.mapAttribute(be.READWRITE | be.PERSIST), type.int32);
    be.define("DictOwnerAdmissionItem")(Item);
    class Owner
    {
      items = [new Item()];
      events = [];
      OnListModified(event, key, key2, value, list) { this.events.push([event, key, list.length]); }
    }
    function defineOwner(Constructor, name, interfaces = [])
    {
      CjsSchema.be.interface(...interfaces)(Constructor);
      CjsSchema.decorateField(Constructor, "items", be.mapAttribute(be.READWRITE | be.PERSIST), type.list("DictOwnerAdmissionItem"));
      be.define(name)(Constructor);
    }
    defineOwner(Owner, "DictOwnerAdmissionOwner", [IListNotify]);
    class Chained extends Owner {}
    CjsSchema.be.chainTo(Owner)(Chained);
    defineOwner(Chained, "DictOwnerAdmissionChained");
    class Omitted extends Owner {}
    defineOwner(Omitted, "DictOwnerAdmissionOmitted");
    class NativeOnly extends IListNotify
    {
      items = [new Item()];
      events = [];
      OnListModified(event) { this.events.push(event); }
    }
    defineOwner(NativeOnly, "DictOwnerAdmissionNativeOnly");
    function check(Constructor, declarations, admitted)
    {
      const owner = new Constructor(), held = owner.items;
      new DictReader({ declarations }).ReadInto(owner, { items: [{value: 2}, null] });
      assert.equal(owner.items, held);
      assert.equal(held.length, 2);
      assert.ok(held[0] instanceof Item);
      assert.equal(held[0].value, 2);
      assert.equal(held[1], null);
      assert.deepEqual(owner.events, admitted ? [[BELIST_UNLOADSTART, 0, 1], [BELIST_INSERTED, 1, 1]] : []);
    }
    for (const declarations of [false, true])
    {
      check(Owner, declarations, true);
      check(Chained, declarations, true);
      check(Omitted, declarations, false);
      check(NativeOnly, declarations, false);
      const created = new DictReader({ declarations }).CreateObject({ items: [{value: 3}, null] }, Owner);
      assert.equal(created.items[0].value, 3);
      assert.equal(created.items[1], null);
      assert.deepEqual(created.events, []);
    }
    const classes = new BlueClasses();
    const registration = classes.GetClassRegistration("IListNotify");
    assert.ok(registration);
    try
    {
      classes.UnregisterClasses([{ name: "IListNotify" }]);
      assert.equal(classes.QueryThisInterface(new Owner(), IListNotify, Owner, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
      for (const declarations of [false, true])
      {
        check(Owner, declarations, false);
        check(Chained, declarations, false);
      }
    }
    finally
    {
      classes.RegisterClasses([registration]);
    }
    for (const declarations of [false, true])
    {
      check(Owner, declarations, true);
      check(Chained, declarations, true);
    }
  `, readerURL, schemaURL, notifyURL, classesURL, constantsURL ], { encoding: "utf8", timeout: 15000 });
  assert.equal(probe.status, 0, probe.error?.message ?? (probe.stderr || probe.stdout));
});
