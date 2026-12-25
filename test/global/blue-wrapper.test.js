import { CjsGraphState } from "../../npm/dist/blue/exposure/graph/CjsGraphState.js";
import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { BlueWrapper } from "../../npm/dist/blue/exposure/BlueWrapper.js";
import { SliceList } from "../../npm/dist/blue/exposure/SliceList.js";
// Composes Blue: a list or member that takes an object claims it through the desMan.
import "../../npm/dist/blue/index.js";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { BlueStructureDataType as DT } from "../../npm/dist/blue/exposure/consts/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";
import { IListNotify } from "../../npm/dist/blue/exposure/interfaces/IListNotify.js";
import { IBlueStructureListNotify } from "../../npm/dist/blue/exposure/interfaces/IBlueStructureListNotify.js";
import { meta } from "../../npm/dist/blue/exposure/meta.js";
import { be, type } from "../../npm/dist/blue/exposure/index.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { listHolders } from "../support/listMembers.js";

/** Records each list event as [event, key]. */
class Recorder extends IListNotify
{
  events = [];
  OnListModified(event, key) { this.events.push([ event, key ]); }
}

BlueClasses.initialize();

const url = path => new URL(path, import.meta.url).href;

/** Builds decorated test classes, as schema-exposure-bag.test.js does. */
async function load(source)
{
  const header = `import { exposure as be } from ${JSON.stringify(url("../../npm/dist/blue/exposure/be.js"))};
import { meta, type } from ${JSON.stringify(url("../../npm/dist/blue/exposure/index.js"))};
import { BlueList } from ${JSON.stringify(url("../../npm/dist/blue/exposure/BlueList.js"))};
import { INotify } from ${JSON.stringify(url("../../npm/dist/blue/exposure/interfaces/INotify.js"))};
import { IListNotify } from ${JSON.stringify(url("../../npm/dist/blue/exposure/interfaces/IListNotify.js"))};
import { IRoot } from ${JSON.stringify(url("../../npm/dist/blue/exposure/IRoot.js"))};\n`;
  const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { Item, Owner } = await load(`
  @be.define({ name: "BlueWrapperTestItem", members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ] })
  export class Item extends IRoot
  {
    @type.int32 value = 0;
  }

  @be.define({
    name: "BlueWrapperTestOwner",
    interfaces: [ INotify ],
    members: [
      [ be.ATTR, "count", be.READWRITE | be.PERSIST | be.NOTIFY ],
      [ be.ATTR, "speed", be.READ ],
      [ be.ATTR, "position", be.READWRITE ],
      [ be.ATTR, "child", be.READWRITE ],
      [ be.ATTR, "items", be.READ ],
      [ be.METHOD, "Rebuild" ]
    ]
  })
  export class Owner extends IRoot
  {
    @type.uint32 count = 0;
    @type.float32 speed = 2;
    @type.vec3 position = new Float32Array(3);
    @type.object.ref("BlueWrapperTestItem") child = null;
    @type.list("BlueWrapperTestItem") items = new BlueList(Item, { className: "BlueWrapperTestItem" });
    modified = [];
    OnModified(name) { this.modified.push(name); return true; }
    Rebuild(a) { return [ this.count, a ]; }
  }
`);

/** An item holding `value`. */
function MakeItem(value)
{
  const item = new Item();
  item.value = value;
  return item;
}

test("create keeps one wrapper per object in the object's state (BluePyWrap.cpp:131-186)", () =>
{
  const owner = new Owner();
  const wrap = BlueWrapper.create(owner);
  assert.equal(BlueWrapper.create(owner), wrap);
  assert.equal(owner.__cjs.wrapper, wrap, "BlueLockData::mWrapper is the state's wrapper");
  assert.equal(wrap.Object(), owner);
  assert.equal(BlueWrapper.getIRoot(wrap), owner);
  assert.equal(BlueWrapper.getIRoot(owner), null, "anything that is not a wrapper unwraps to null (cpp:225-239)");
  assert.equal(wrap.PyCompare(BlueWrapper.create(owner), 2), true);
  assert.throws(() => wrap.PyCompare(BlueWrapper.create(owner), 0), TypeError);
});

test("PyGetAttr converts by the row's type: numbers as stored, floats as a new array, objects as wrappers", () =>
{
  const owner = new Owner();
  owner.count = 4;
  owner.position.set([ 1, 2, 3 ]);
  const child = MakeItem(7);
  owner.child = child;
  const wrap = BlueWrapper.create(owner);

  assert.equal(wrap.PyGetAttr("count"), 4);
  assert.equal(wrap.PyGetAttr("speed"), 2);
  const position = wrap.PyGetAttr("position");
  assert.deepEqual(position, [ 1, 2, 3 ]);
  position[0] = 9;
  assert.equal(owner.position[0], 1, "a float array comes back as a copy (BlueVariable.cpp:766-769)");
  assert.equal(wrap.PyGetAttr("child"), BlueWrapper.create(child));
  assert.equal(wrap.PyGetAttr("child").PyGetAttr("value"), 7);
  assert.deepEqual(wrap.PyGetAttr("Rebuild")(5), [ 4, 5 ], "a method comes back bound to the object");
  assert.equal(wrap.PyGetAttr("__typename__"), "BlueWrapperTestOwner");
  assert.equal(wrap.PyGetAttr("__iroot__"), owner);
  assert.ok(Object.hasOwn(wrap.PyGetAttr("__dict__"), "count"));
  assert.throws(() => wrap.PyGetAttr("missing"), TypeError);
});

test("an element row reads and writes its own element, not the whole array (BluePyWrap.cpp:696-697, 932-933)", () =>
{
  class SplitHolder extends IRoot { splits = new Float32Array([ 1, 2, 3, 4 ]); }
  meta.decorateField(SplitHolder, "splits", type.float32.array(4));
  be.define({
    name: "BlueWrapperTestSplitHolder",
    members: [ [ be.ATTR_INDEX, "Split1", be.READWRITE, 1, "splits" ], [ be.ATTR_INDEX, "Split3", be.READWRITE, 3, "splits" ] ]
  })(SplitHolder);
  const holder = new SplitHolder(), wrap = BlueWrapper.create(holder);

  assert.equal(wrap.PyGetAttr("Split3"), 4);
  wrap.PySetAttr("Split1", 9);
  assert.deepEqual(Array.from(holder.splits), [ 1, 9, 3, 4 ]);
  assert.equal(wrap.PyGetAttr("Split1"), 9);
});

test("PySetAttr writes through the row, refuses a read-only member, and calls OnModified for NOTIFY (cpp:747-983)", () =>
{
  const owner = new Owner();
  const wrap = BlueWrapper.create(owner);

  wrap.PySetAttr("count", 12);
  assert.equal(owner.count, 12);
  assert.deepEqual(owner.modified, [ "count" ]);

  wrap.PySetAttr("position", [ 4, 5, 6 ]);
  assert.deepEqual(Array.from(owner.position), [ 4, 5, 6 ]);
  assert.deepEqual(owner.modified, [ "count" ], "a member without NOTIFY tells nobody");

  assert.throws(() => wrap.PySetAttr("speed", 3), /read-only/);
  assert.throws(() => wrap.PySetAttr("count", "x"), TypeError);
  assert.throws(() => wrap.PySetAttr("count", undefined), /Can't delete/);
  assert.throws(() => wrap.PySetAttr("missing", 1), TypeError);

  const child = MakeItem(3);
  wrap.PySetAttr("child", BlueWrapper.create(child));
  assert.equal(owner.child, child);
  assert.throws(() => wrap.PySetAttr("child", child), /IRoot/, "an object is given as its wrapper");
  assert.throws(() => wrap.PySetAttr("child", BlueWrapper.create(new Owner())), /correct interface/);
  wrap.PySetAttr("child", null);
  assert.equal(owner.child, null);
});

test("A wrapped list is read and changed through IList, so its owner is told", () =>
{
  const owner = new Owner();
  const recorder = new Recorder(), events = recorder.events;
  owner.items.SetNotify(recorder);
  const a = MakeItem(1), b = MakeItem(2), c = MakeItem(3);
  owner.items.Append(a);
  owner.items.Append(b);
  events.length = 0;

  const list = BlueWrapper.create(owner).PyGetAttr("items");
  assert.equal(list.Object(), owner.items);
  assert.equal(list.PyseqLength(), 2);
  assert.equal(list.PyseqGetItem(-1), BlueWrapper.create(b));
  assert.throws(() => list.PyseqGetItem(2), RangeError);
  assert.equal(list.PyseqContains(BlueWrapper.create(a)), true);
  assert.equal(list.PyseqContains(a), false, "an unwrapped object is not found");
  assert.equal(list.PyNumeric_NonZero(), true);

  list.PyseqAssignItem(0, BlueWrapper.create(c));
  assert.deepEqual(Array.from(owner.items), [ c, b ]);
  assert.deepEqual(events, [ [ BLUELISTEVENT.BELIST_INSERTED, 0 ], [ BLUELISTEVENT.BELIST_REMOVED, 1 ] ]);

  const slice = list.PyseqSlice(-1, 5);
  assert.equal(slice.Object().constructor, SliceList);
  assert.deepEqual(Array.from(slice.Object()), [ b ]);
  assert.deepEqual(Array.from(list.PyseqConcat(slice).Object()), [ c, b, b ]);

  list.PyseqAssignSlice(0, 2, [ BlueWrapper.create(a) ]);
  assert.deepEqual(Array.from(owner.items), [ a ]);
  assert.equal(events.at(-2)[0], BLUELISTEVENT.BELIST_UNLOADSTART, "the whole list goes in one Remove(-1)");

  assert.throws(() => BlueWrapper.create(owner).PyseqLength(), /is not a list/);
});

test("PyseqRepeat repeats the list n times (Fixes CE-242: Carbon reads GetAt(i), BluePyWrap.cpp:1270)", () =>
{
  const owner = new Owner();
  const a = MakeItem(1), b = MakeItem(2);
  owner.items.Append(a);
  owner.items.Append(b);
  const list = BlueWrapper.create(owner.items);

  assert.deepEqual(Array.from(list.PyseqRepeat(2).Object()), [ a, b, a, b ]);
  assert.deepEqual(Array.from(list.PyseqRepeat(3).Object()), [ a, b, a, b, a, b ], "past the size, where Carbon fails");
  assert.deepEqual(Array.from(list.PyseqRepeat(-1).Object()), []);
});

test("Concatenating lists of two item types succeeds: SliceList is BlueList<IRoot> (BluePyWrap.cpp:1188-1218)", () =>
{
  const owner = new Owner();
  const a = MakeItem(1), other = new Owner();
  owner.items.Append(a);
  const second = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be })(Owner);
  second.Append(other);

  const joined = BlueWrapper.create(owner.items).PyseqConcat(BlueWrapper.create(second)).Object();
  assert.equal(joined.constructor, SliceList);
  assert.deepEqual(Array.from(joined), [ a, other ]);

  const info = {};
  joined.GetInfo(info);
  assert.equal(info.clsid, "BlueWrapperTestItem", "the new list answers the first list's info");
});

/** A structure-list item class: a position at 0 and a bone index at 12. */
class WrapperRecord { position = new Float32Array(3); boneIndex = 0; }
meta.decorateField(WrapperRecord, "position", meta.struct.FLOAT32_3(0));
meta.decorateField(WrapperRecord, "boneIndex", meta.struct.INT32_1(12));
meta.struct.define({ size: 16 })(WrapperRecord);
meta.define({ name: "BlueWrapperTestRecord" })(WrapperRecord);

test("GetStructureDefinition on a wrapped BlueStructureList reaches its own method (BlueStructureList.h:347-357)", () =>
{
  const list = new BlueStructureList(WrapperRecord);

  assert.deepEqual(BlueWrapper.create(list).PyGetAttr("GetStructureDefinition")(), [
    [ "position", DT.FLOAT32_3, 0, null ],
    [ "boneIndex", DT.INT32_1, 12, null ]
  ]);
  assert.equal(Object.hasOwn(BlueWrapper, "blueStructureList_PyGetStructureDefinition"), false, "one port, on its own class");
});

test("a wrapped structure list answers length, item and item assignment through IBlueStructureList (BluePyWrap.cpp:1714-1788)", () =>
{
  const list = new BlueStructureList(WrapperRecord), changes = [];
  list.Append(Object.assign(new WrapperRecord(), { boneIndex: 3 }));
  list.Append(Object.assign(new WrapperRecord(), { boneIndex: 4 }));
  list.SetNotify({ OnStructureListModified: (event, item, index) => changes.push([ event, index ]) });
  const wrapper = BlueWrapper.create(list);

  assert.equal(wrapper.PyStructureListLength(), 2);
  assert.deepEqual(wrapper.PyStructureListGetItem(1), { position: [ 0, 0, 0 ], boneIndex: 4 });
  assert.throws(() => wrapper.PyStructureListGetItem(2), { name: "RangeError", message: "list index 2 out of range, size is 2" });

  const stored = list.GetAt(0), position = stored.position;
  wrapper.PyStructureListAssignItem(0, { position: [ 1, 2, 3 ], boneIndex: 7 });
  assert.equal(list.GetAt(0), stored, "the record is converted in place");
  assert.equal(stored.position, position);
  assert.deepEqual([ Array.from(stored.position), stored.boneIndex ], [ [ 1, 2, 3 ], 7 ]);
  assert.throws(() => wrapper.PyStructureListAssignItem(0, { position: [ 1 ], boneIndex: 7 }), { name: "TypeError", message: "value can not be converted to structure" });

  wrapper.PyStructureListAssignItem(1);
  assert.equal(list.GetSize(), 1, "no value removes the record, Python's del");
  assert.deepEqual(changes, [ [ IBlueStructureListNotify.Event.BLUE_STRUCTURE_LIST_ITEM_CHANGED, 0 ], [ IBlueStructureListNotify.Event.BLUE_STRUCTURE_LIST_REMOVED, 1 ] ]);
});

test("Destroy and PyDestroy leave the wrapper holding nothing; nothing is locked or freed", () =>
{
  const owner = new Owner();
  const wrap = BlueWrapper.create(owner);
  wrap.Destroy();
  assert.equal(wrap.Object(), null);
  assert.throws(() => wrap.PyGetAttr("count"), /no longer valid/);
  assert.equal(owner.IsDestructed(), false, "the object is not ended by its wrapper");

  const other = new Owner();
  const released = BlueWrapper.create(other);
  released.PyDestroy();
  assert.equal(other.__cjs.wrapper, null);
  assert.equal(released.Object(), null);
  assert.notEqual(BlueWrapper.create(other), released, "a released wrapper is never handed out again");
});

test("TypeInfo gives each member's row facts; the conversions follow Carbon's arms", () =>
{
  const owner = new Owner();
  const [ classInfo, , members, methods ] = BlueWrapper.create(owner).TypeInfo();
  assert.equal(classInfo.classname, "BlueWrapperTestOwner");
  assert.equal(members.count.editflags & 0x4, 0x4);
  assert.equal(typeof members.count.description, "string");
  assert.ok(Object.hasOwn(methods, "Rebuild"));

  const row = ClassInfo.exposeToBlue(Owner).memberTable.find(entry => entry.name === "count");
  assert.equal(BlueWrapper.blueConvertValueToPython(row, owner), 0);
  assert.equal(BlueWrapper.blueConvertValueFromPython(row, owner, 9), true);
  assert.equal(owner.count, 9);
  assert.throws(() => BlueWrapper.blueConvertValueToPython({ type: 16, key: "x" }, { x: [] }), /Error converting type/,
    "DOUBLEARRAY has no ConvertToPython in Carbon (BlueVariable.cpp:779-796)");
});

test("What JavaScript cannot serve throws, naming why", () =>
{
  const wrap = BlueWrapper.create(new Owner());
  for (const call of [ () => wrap.Lock(), () => wrap.PyHash(), () => wrap.MapMember(0), () => wrap.BinaryFunc(0, null, "+"),
    () => wrap.PySeqSubscript(0), () => BlueWrapper.initPyType(), () => BlueWrapper.getWrapperList() ])
    assert.throws(call);

  // The six type-object initializers (BluePyWrap.cpp:1790-1926).
  for (const name of [ "initializeStandardTypeObject", "initializeNumericTypeObject", "initializeDictTypeObject",
    "initializeListTypeObject", "initializeStructureListTypeObject", "initializeTypeObjectCommon" ])
    assert.throws(() => BlueWrapper[name](null, "x"), new RegExp(`BlueWrapper.${name}: JavaScript has no Python type object`));
});

test("wrapper creation retains state identity and calls setup only for the first wrapper", t =>
{
  const owner = new Owner();
  owner.__cjs = new CjsGraphState();
  const state = owner.__cjs;
  state.state = CjsGraphState.State.PENDING;
  state.guid = 23;
  const calls = [];
  t.mock.method(BlueWrapper.prototype, "IncType", () =>
  {
    calls.push("IncType");
  });
  t.mock.method(BlueWrapper.prototype, "TraceBack", () =>
  {
    calls.push("TraceBack");
  });
  const wrapper = BlueWrapper.create(owner);
  assert.equal(BlueWrapper.create(owner), wrapper);
  assert.equal(owner.__cjs, state);
  assert.equal(state.wrapper, wrapper);
  assert.equal(state.state, CjsGraphState.State.PENDING);
  assert.equal(state.guid, 23);
  assert.deepEqual(calls, [ "IncType", "TraceBack" ]);
});

test("wrapper creation allocates state without the legacy Graph helper", () =>
{
  const owner = new Owner();
  assert.equal(owner.__cjs, null);
  const wrapper = BlueWrapper.create(owner);
  assert.equal(owner.__cjs.constructor, CjsGraphState);
  assert.equal(owner.__cjs.wrapper, wrapper);
  assert.equal(BlueWrapper.create(owner), wrapper);
});

test("PySetAttr on a pointer member claims the new object and releases the old one (BlueVariable.cpp:352-401, 817-851)", async t =>
{
  const { blue } = await import("../../npm/dist/blue/index.js");
  class PointerHolder extends IRoot { child = null; peer = null; }
  meta.decorateField(PointerHolder, "child", type.object.ref("IRoot"));
  meta.decorateField(PointerHolder, "peer", type.object.weak("IRoot"));
  be.define({ name: "BlueWrapperPointerHolder", inherit: [ IRoot ],
    members: [ [ be.ATTR, "child", be.READWRITE ], [ be.ATTR, "peer", be.READWRITE ] ] })(PointerHolder);

  const events = [];
  t.mock.method(blue.desMan, "Claim", object => events.push([ "claim", object ]));
  t.mock.method(blue.desMan, "ReleaseChild", (entry, child) => { if (entry.edgeKind !== "weak") events.push([ "release", child ]); });
  // IRoot is an interface, so the pointed-to objects are of a class.
  class PlainRoot extends IRoot {}
  be.define({ name: "BlueWrapperPlainRoot", inherit: [ IRoot ] })(PlainRoot);
  const holder = new PointerHolder(), first = new PlainRoot(), second = new PlainRoot();
  const wrap = BlueWrapper.create(holder);

  wrap.PySetAttr("child", BlueWrapper.create(first));
  wrap.PySetAttr("child", BlueWrapper.create(first));
  wrap.PySetAttr("child", BlueWrapper.create(second));
  wrap.PySetAttr("child", null);
  assert.deepEqual(events, [ [ "claim", first ], [ "claim", first ], [ "claim", second ], [ "release", first ], [ "release", second ] ]);
  assert.equal(holder.child, null);

  events.length = 0;
  wrap.PySetAttr("peer", BlueWrapper.create(first));
  wrap.PySetAttr("peer", null);
  assert.deepEqual(events, [], "a weak member takes nothing and lets go of nothing");
});
