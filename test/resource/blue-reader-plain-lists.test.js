import assert from "node:assert/strict";
import test from "node:test";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { IList } from "../../npm/dist/blue/exposure/interfaces/IList.js";
import { IListNotify } from "../../npm/dist/blue/exposure/interfaces/IListNotify.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { meta, be, type } from "../../npm/dist/blue/exposure/index.js";
import { bindListMember } from "../support/listMembers.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
// Composes Blue: a list or member that takes an object claims it through the desMan.
import "../../npm/dist/blue/index.js";

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

const { BELIST_UNLOADSTART, BELIST_LOADFINISHED } = BLUELISTEVENT;
const itemName = "BlueReaderPlainListItem";
const ownerName = "BlueReaderPlainListOwner";

class Item extends IRoot
{
  value = 0;
  initializeCount = 0;
  Initialize() { this.initializeCount++; }
}
meta.decorateField(Item, "value", type.int32);
meta.define(Item, { name: itemName, interfaces: [ IInitialize ], members: [
    [ be.ATTR, "value", 16 ]
  ] });

function Info(list)
{
  const info = {};
  list.GetInfo(info);
  return info;
}

class Owner extends IRoot
{
  items = new BlueList();
  name = "";
  events = [];
  initializeCount = 0;
  initialItems = this.items;

  constructor() { super(); bindListMember(this.items, Owner, "items"); this.items.SetNotify(this); }

  OnListModified(event, key, key2, value, list)
  {
    this.events.push({ event, key, key2, value, list, notify: Info(list).notify,
      items: Array.from(list), childInitializeCounts: Array.from(list, item => item.initializeCount) });
  }

  Initialize()
  {
    this.initializeCount++;
    this.initializedItems = Array.from(this.items);
    this.childInitializeCounts = Array.from(this.items, item => item.initializeCount);
  }
}
meta.decorateField(Owner, "name", type.string);
meta.decorateField(Owner, "items", type.list(itemName));
meta.define(Owner, { name: ownerName, interfaces: [ IListNotify, IInitialize ], inherit: [ IListNotify ], members: [
    [ be.ATTR, "name", 16 ],
    [ be.ATTR, "items", 17 ]
  ] });

const classes = { [itemName]: Item, [ownerName]: Owner };

function AssertOwned(owner)
{
  assert.equal(owner.items, owner.initialItems);
  assert.equal(exposedInterfaces(owner.items.constructor).has(IList), true);
  const info = Info(owner.items);
  assert.equal(info.iid, Item);
  assert.equal(info.clsid, itemName);
  assert.equal(info.listOps, 0);
  assert.equal(info.notify, owner);
}

class FilterBase { inheritedHidden = "retained"; }
meta.decorateField(FilterBase, "inheritedHidden", type.string);
meta.define(FilterBase, { name: "BlueReaderFilterBase", members: [
    [ be.ATTR, "inheritedHidden", 16 ]
  ] });
class FilterOwner extends FilterBase
{
  value = 0;
  readonly = 4;
  cache = { retained: true };
  hiddenPersisted = "old";
}
meta.decorateField(FilterOwner, "value", type.int32);
meta.decorateField(FilterOwner, "readonly", type.int32);
meta.decorateField(FilterOwner, "cache", type.resource());
meta.decorateField(FilterOwner, "hiddenPersisted", type.string);
meta.define(FilterOwner, { name: "BlueReaderFilterOwner", chainTo: FilterBase, members: [
    [ be.ATTR, "value", 16 ],
    [ be.ATTR, "readonly", 1 ],
    [ be.ATTR, "cache", 16 ],
    [ be.ATTR, "hiddenPersisted", 24 ]
  ] });

class Notified
{
  value = 0;
  notifications = [];
  OnModified(name) { this.notifications.push([name, this.value]); return true; }
}
meta.decorateField(Notified, "value", type.int32);
meta.define(Notified, { name: "BlueReaderPlainNotified", interfaces: [ INotify ], members: [
    [ be.ATTR, "value", 20 ]
  ] });
class UnexposedNotify extends Notified {}
// No chain, so INotify is not mapped. It maps value itself, as Carbon's table would have to.
meta.decorateField(UnexposedNotify, "value", type.int32);
meta.define(UnexposedNotify, { name: "BlueReaderPlainUnexposedNotify", interfaces: [ UnexposedNotify ], members: [
    [ be.ATTR, "value", 20 ]
  ] });

class LegacyOwner extends Owner
{
  SetValues(values, options) { this.legacyCall = { values, options }; }
}
meta.define(LegacyOwner, { name: "BlueReaderPlainLegacyOwner", chainTo: Owner });

test("YamlReader preserves declared list ownership and initializes children before list completion", () =>
{
  const source = `type: ${ownerName}\nname: red\nitems:\n- &child {type: ${itemName}, value: 12}\n- *child\n- null\n`;
  const owner = new YamlReader().CreateObjectFromString(source);
  AssertOwned(owner);
  assert.equal(owner.items.length, 2);
  assert.equal(owner.items[0], owner.items[1]);
  assert.ok(owner.items[0] instanceof Item);
  assert.equal(owner.items[0].value, 12);
  assert.deepEqual(owner.events.map(entry => entry.event), [BELIST_LOADFINISHED]);
  assert.equal(owner.events[0].notify, owner);
  assert.deepEqual(owner.events[0].childInitializeCounts, [1, 1]);
  assert.equal(owner.initializeCount, 1);
  assert.equal(owner.items[0].initializeCount, 1);
  assert.deepEqual(owner.childInitializeCounts, [1, 1]);
  const values = blue.classes.graph.GetValues(owner);
  assert.equal(values.items[0].value, 12);
  assert.equal(values.items[1]._ref, values.items[0]._id, "graph values encodes shared object identity");
});

test("strict YamlReader refuses undeclared attributes and unresolved classes", () =>
{
  const reader = new YamlReader();
  reader.isStrict = true;
  assert.throws(() => reader.CreateObjectFromString(`type: ${ownerName}\nunknownOwner: 7\n`), /unknownOwner/);
  assert.throws(() => reader.CreateObjectFromString("type: UnresolvedPlainListCarrier\n"));
});

test("YamlReader's native setting suppresses mapped Initialize", () =>
{
  const reader = new YamlReader();
  reader.SetDoInitialize(false);
  const owner = reader.CreateObjectFromString(`type: ${ownerName}\nitems:\n- {type: ${itemName}, value: 15}\n`);
  AssertOwned(owner);
  assert.equal(owner.items[0].value, 15);
  assert.equal(owner.items[0].initializeCount, 0);
  assert.equal(owner.initializeCount, 0);
});
