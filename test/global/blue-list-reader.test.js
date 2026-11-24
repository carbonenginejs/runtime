import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { be, meta, type } from "../../src/blue/schema/index.js";
import { BlueList } from "../../src/blue/exposure/BlueList.js";
import { IList } from "../../src/blue/exposure/IList.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { IListNotify } from "../../src/blue/exposure/IListNotify.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { BLUELISTEVENT } from "../../src/global/consts/blue.js";

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

const { BELIST_UNLOADSTART, BELIST_LOADFINISHED } = BLUELISTEVENT;
const itemName = "BlueListReaderItem";

class Item { value = 0; }
meta.decorateField(Item, "value", type.int32);
meta.define(Item, { name: itemName, interfaces: [ Item ], members: [
    [ be.ATTR, "value", 16 ]
  ] });

class WrongItem extends Item {}
// No chain: it is not an Item to the list. It maps value itself, as Carbon's table would have to.
meta.decorateField(WrongItem, "value", type.int32);
meta.define(WrongItem, { name: "BlueListReaderWrongItem", interfaces: [ WrongItem ], members: [
    [ be.ATTR, "value", 16 ]
  ] });

class Owner
{
  items = new BlueList(Item, { className: itemName, listOps: IList.LISTOPS.LIST_READONLY });
  target = null;
  ordinary = [];
  numbers = [];
}
meta.decorateField(Owner, "items", type.list(itemName));
meta.decorateField(Owner, "target", type.rootRef(itemName));
meta.decorateField(Owner, "ordinary", type.list(itemName));
meta.decorateField(Owner, "numbers", type.array("int32"));
meta.define(Owner, { name: "BlueListReaderOwner", members: [
    [ be.ATTR, "items", 16 ],
    [ be.ATTR, "target", 16 ],
    [ be.ATTR, "ordinary", 16 ],
    [ be.ATTR, "numbers", 16 ]
  ] });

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
meta.define(LiveOwner, { name: "BlueListReaderLiveOwner", chainTo: Owner, interfaces: [ IListNotify ] });

test("creation and an unexposed lookalike do not receive live-edit callbacks", () =>
{
  const created = new DictReader().CreateObject({ _type: "BlueListReaderLiveOwner", ordinary: [ { value: 1 } ] });
  assert.deepEqual(created.events, []);
  const owner = new Owner();
  owner.OnListModified = () => { assert.fail("interface exposure is required"); };
  new DictReader().ReadIRoot(owner, { ordinary: [ { value: 2 } ] });
  assert.equal(owner.ordinary[0].value, 2);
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
  new DictReader().ReadIRoot(owner, { items: [ { value: 1 } ] });
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART ]);
  assert.deepEqual(Events(replacement), [ BELIST_LOADFINISHED ]);
  assert.equal(Info(list).notify, replacement);
});

test("native Append rejection skips wrong nominal exposure and continues to completion", () =>
{
  const { owner, list, observer } = Setup();
  const wrong = new WrongItem();
  assert.equal(CjsGraph.cast(wrong, Item), wrong, "ordinary inheritance is insufficient admission");
  new DictReader().ReadIRoot(owner, { items: [ wrong, { value: 3 }, { _type: "BlueListReaderWrongItem", value: 4 } ] });
  assert.deepEqual(list.map(item => item.value), [ 3 ]);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
  observer.events.length = 0;
  new DictReader().ReadIRoot(owner, { items: [ wrong ] });
  assert.equal(list.length, 0);
  assert.deepEqual(Events(observer), [ BELIST_UNLOADSTART, BELIST_LOADFINISHED ]);
});

test("backward and repeated references retain live object identities", () =>
{
  const { owner, list, observer } = Setup();
  const live = MakeItem(5);
  new DictReader().ReadIRoot(owner, { target: { _id: "back", value: 1 }, items: [ { _ref: "back" }, live, { _ref: "back" } ] });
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
  new DictReader().ReadIRoot(owner, {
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

