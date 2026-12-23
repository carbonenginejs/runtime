import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../src/blue/exposure/ClassInfo.js";
import { BlueStructureDataType as DT, VARTYPE } from "../../src/blue/exposure/consts/index.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { BlueStructureDefinition } from "../../src/blue/exposure/BlueStructureDefinition.js";
import { IBlueStructureListNotify } from "../../src/blue/exposure/interfaces/IBlueStructureListNotify.js";
import { meta } from "../../src/blue/exposure/meta.js";

const { BLUE_STRUCTURE_LIST_INSERTED, BLUE_STRUCTURE_LIST_REMOVED, BLUE_STRUCTURE_LIST_CLEARED, BLUE_STRUCTURE_LIST_ITEM_CHANGED } = IBlueStructureListNotify.Event;

/** The locator table, as Carbon writes it (trinity/trinity/Eve/SpaceObject/Utils/EveLocatorSets.cpp:32-39). */
function LocatorDefinition()
{
  return [
    BlueStructureDefinition.create__AllFields("position", DT.FLOAT32_3, 0),
    BlueStructureDefinition.create__AllFields("direction", DT.FLOAT32_4, 12),
    BlueStructureDefinition.create__AllFields("scale", DT.FLOAT32_3, 28),
    BlueStructureDefinition.create__AllFields("boneIndex", DT.INT32_1, 40),
    BlueStructureDefinition.create__AllFields("partTag", DT.UINT32_1, 44)
  ];
}

/** The locator record, the item class: the table's members at Carbon's offsets. */
class TestLocator
{
  position = new Float32Array(3);
  direction = Float32Array.of(0, 0, 0, 1);
  scale = Float32Array.of(1, 1, 1);
  boneIndex = -1;
  partTag = 0;
}
for (const [ name, kind, offset ] of [ [ "position", "FLOAT32_3", 0 ], [ "direction", "FLOAT32_4", 12 ], [ "scale", "FLOAT32_3", 28 ],
  [ "boneIndex", "INT32_1", 40 ], [ "partTag", "UINT32_1", 44 ] ]) meta.decorateField(TestLocator, name, meta.struct[kind](offset));
meta.struct.define({ size: 48 })(TestLocator);
meta.define({ name: "BlueStructureListTestLocator" })(TestLocator);

function Locator(boneIndex)
{
  return { position: [ 1, 2, 3 ], direction: [ 0, 0, 0, 1 ], scale: [ 1, 1, 1 ], boneIndex, partTag: 0 };
}

/** Records every OnStructureListModified call. */
class Recorder extends IBlueStructureListNotify
{
  calls = [];

  OnStructureListModified(event, item, index, list)
  {
    this.calls.push({ event, item, index, list });
  }
}

function LocatorList()
{
  return new BlueStructureList(TestLocator);
}

test("BlueStructureList registers as Carbon's class with its interfaces", () =>
{
  const info = ClassInfo.exposeToBlue(BlueStructureList);
  assert.equal(info.classId, "StructureList");
  for (const name of [ "IBlueStructureList", "ICopierCustomAssignment" ]) assert.ok(info.compiled.interfaces.has(name), name);
});

test("the item class gives the table and size; SetStructureDefinition holds a table and counts its members (BlueStructureList.h:77-88)", () =>
{
  const list = LocatorList();
  assert.deepEqual(list.GetStructureDefinition().map(({ name, key, dataType, offset }) => [ name, key, dataType, offset ]),
    LocatorDefinition().map(({ name, key, dataType, offset }) => [ name, key, dataType, offset ]));
  assert.equal(list.GetMemberCount(), 5);
  assert.equal(list.GetStructureSize(), 48);
  assert.equal(list.GetSize(), 0);
  assert.equal(list.empty(), true);
  assert.ok(Array.isArray(list));

  const sd = LocatorDefinition().slice(0, 2);
  list.SetStructureDefinition(sd);
  assert.equal(list.GetStructureDefinition(), sd);
  assert.equal(list.GetMemberCount(), 2);
});

test("Append and Insert copy the record and notify INSERTED with the caller's record (BlueStructureList.h:128-143)", () =>
{
  const list = LocatorList(), recorder = new Recorder();
  assert.equal(list.SetNotify(recorder), null);

  const first = Locator(1), second = Locator(2);
  assert.equal(list.Append(first), true);
  assert.equal(list.Insert(0, second), true);

  assert.deepEqual([ ...list ].map(item => item.boneIndex), [ 2, 1 ]);
  assert.notEqual(list.GetAt(1), first, "stored by value");
  assert.equal(list.GetAt(1).constructor, TestLocator, "in an instance of the item class");
  assert.ok(ArrayBuffer.isView(list.GetAt(1).position), "into the item class's storage");
  first.position[0] = 99;
  assert.equal(list.GetAt(1).position[0], 1, "a later edit of the caller's record does not reach the list");

  assert.deepEqual(recorder.calls.map(({ event, item, index }) => [ event, item, index ]),
    [ [ BLUE_STRUCTURE_LIST_INSERTED, first, 0 ], [ BLUE_STRUCTURE_LIST_INSERTED, second, 0 ] ]);
  assert.equal(recorder.calls[0].list, list);
});

test("Remove notifies REMOVED with the removed record; Clear and clear notify CLEARED (BlueStructureList.h:145-158, 240-244)", () =>
{
  const list = LocatorList(), recorder = new Recorder();
  for (const bone of [ 1, 2, 3 ]) list.Append(Locator(bone));
  list.SetNotify(recorder);

  const removed = list.GetAt(1);
  assert.equal(list.Remove(1), true);
  assert.deepEqual([ ...list ].map(item => item.boneIndex), [ 1, 3 ]);
  list.Clear();
  assert.equal(list.size(), 0);
  const fourth = Locator(4);
  list.Append(fourth);
  list.clear();

  assert.deepEqual(recorder.calls.map(({ event, item, index }) => [ event, item, index ]), [
    [ BLUE_STRUCTURE_LIST_REMOVED, removed, 1 ],
    [ BLUE_STRUCTURE_LIST_CLEARED, null, 0 ],
    [ BLUE_STRUCTURE_LIST_INSERTED, fourth, 0 ],
    [ BLUE_STRUCTURE_LIST_CLEARED, null, 0 ]
  ]);
});

test("an edit in place reaches the observer through ItemChanged with the stored record (BlueStructureList.h:165-168)", () =>
{
  const list = LocatorList(), recorder = new Recorder();
  list.Append(Locator(1));
  list.SetNotify(recorder);

  const stored = list.GetAt(0);
  stored.boneIndex = 7;
  list.ItemChanged(0);

  assert.equal(list.GetAt(0).boneIndex, 7);
  assert.deepEqual(recorder.calls.map(({ event, item, index }) => [ event, item, index ]), [ [ BLUE_STRUCTURE_LIST_ITEM_CHANGED, stored, 0 ] ]);
  assert.equal(list.SetNotify(null), recorder, "SetNotify returns the previous observer");
});

test("Resize value-initialises new records as item-class instances and tells no one (BlueStructureList.h:160-163)", () =>
{
  const list = LocatorList(), recorder = new Recorder();
  list.SetNotify(recorder);

  list.Resize(2);
  assert.deepEqual(list.GetAt(1), new TestLocator());
  assert.equal(list.GetAt(1).constructor, TestLocator);
  list.Resize(1);
  assert.equal(list.GetSize(), 1);
  assert.equal(recorder.calls.length, 0);
});

test("AssignTo copies the records by value and leaves the destination's definition (BlueStructureList.h:185-195)", () =>
{
  const source = LocatorList(), dest = LocatorList(), recorder = new Recorder();
  source.Append(Locator(1));
  source.Append(Locator(2));
  dest.Append(Locator(5));
  const kept = dest.GetAt(0), position = kept.position;
  dest.SetNotify(recorder);

  assert.equal(source.AssignTo(dest, null), true);
  assert.deepEqual(dest.GetAt(1), source.GetAt(1));
  assert.notEqual(dest.GetAt(1), source.GetAt(1));
  assert.equal(dest.GetAt(0), kept, "a record the destination holds is assigned in place");
  assert.equal(kept.position, position);
  assert.equal(kept.boneIndex, 1);
  assert.equal(recorder.calls.length, 0);
});

test("the script append converts and checks each member as BlueStructureList_PyObjectToStructure does (BlueStructureList.cpp:396-499)", () =>
{
  const list = LocatorList();

  list.PyAppend({ position: [ 0.1, 2, 3 ], direction: [ 0, 0, 0, 1 ], scale: [ 1, 1, 1 ], boneIndex: -1, partTag: 4294967295 });
  assert.equal(list.GetAt(0).position[0], Math.fround(0.1), "FLOAT32 stores a float");

  assert.throws(() => list.PyAppend({ ...Locator(1), partTag: -1 }), { name: "TypeError", message: "value can not be converted to structure" });
  assert.throws(() => list.PyAppend({ ...Locator(1), partTag: 4294967296 }), { name: "TypeError", message: "value out of range for structure element" });
  assert.throws(() => list.PyAppend({ ...Locator(1), position: [ 1, 2 ] }), { name: "TypeError", message: "value can not be converted to structure" });
  assert.throws(() => list.PyAppend({ ...Locator(1), boneIndex: 1.5 }), { name: "TypeError", message: "value can not be converted to structure" });
  assert.throws(() => list.PyAppend({ ...Locator(1), scale: [ 1, 1, Infinity ] }), { name: "TypeError", message: "value out of range for structure element" });
  assert.equal(list.GetSize(), 1, "a refused record is not appended");
});

test("the script insert folds a negative index through size_t (BlueStructureList.h:299-307, quirk)", () =>
{
  const list = LocatorList(), recorder = new Recorder();
  for (let bone = 0; bone < 5; bone++) list.Append(Locator(bone));
  list.SetNotify(recorder);

  // (2^64 - 1) mod 5 is 0, so -1 becomes 5: an append, not "before the last".
  list.PyInsert(-1, Locator(9));
  assert.equal(list.GetAt(5).boneIndex, 9);
  assert.equal(recorder.calls[0].index, 5);

  // On 6 records -1 becomes 6 + (2^64 - 1) mod 6 = 9, past the end.
  list.PyInsert(-1, Locator(10));
  assert.equal(recorder.calls[1].index, 9);
  assert.equal(list.GetAt(6).boneIndex, 10);

  list.PyInsert(100, Locator(11));
  assert.equal(recorder.calls[2].index, 7, "an index past the end becomes the end");
});

test("the script removeAt refuses an index outside the list (BlueStructureList.h:324-345)", () =>
{
  const list = LocatorList();
  list.Append(Locator(1));

  assert.throws(() => list.PyRemoveAt(1), { name: "RangeError", message: "Structure list removeAt index 1 out of range" });
  assert.throws(() => list.PyRemoveAt(-1), RangeError);
  list.PyRemoveAt(0);
  assert.equal(list.GetSize(), 0);
});

test("the script GetStructureDefinition gives name, type, offset and the chooser rows (BlueStructureList.cpp:501-526)", () =>
{
  const chooser = [ [ "OFF", 0, "" ], [ "ON", 1, "Lit" ] ];
  const list = LocatorList();
  list.SetStructureDefinition([
    BlueStructureDefinition.create__AllFields("mode", DT.INT32_1, 0, chooser),
    BlueStructureDefinition.create__AllFields("value", DT.FLOAT32_1, 4)
  ]);

  const rows = list.PyGetStructureDefinition();
  assert.deepEqual(rows, [ [ "mode", DT.INT32_1, 0, chooser ], [ "value", DT.FLOAT32_1, 4, null ] ]);
  assert.notEqual(rows[0][3], chooser);
});

test("the script GetDefaultValue gives null or the default as a script record (BlueStructureList.h:359-374)", () =>
{
  const list = LocatorList();
  list.SetStructureDefinition([ BlueStructureDefinition.create__AllFields("half", DT.FLOAT16_2, 0) ]);
  assert.equal(list.PyGetDefaultValue(), null);

  const defaultValue = { half: [ 0x3c00, 0xc000 ] };
  list.SetDefaultValue(defaultValue);
  assert.equal(list.GetDefaultValue(), defaultValue);
  assert.deepEqual(list.PyGetDefaultValue(), { half: [ 1, -2 ] }, "FLOAT16 half bits read back as floats");
});

test("convertStructureDefinitionToBeVar fills the row as Carbon does, quirks included (BlueStructureList.cpp:308-348)", () =>
{
  const chooser = [ [ "A", 0, "" ] ];
  const convert = (dataType, rowChooser = null) =>
    BlueStructureList.convertStructureDefinitionToBeVar(BlueStructureDefinition.create__AllFields("m", dataType, 12, rowChooser));

  const byte = convert(DT.UBYTE_3, chooser);
  assert.deepEqual([ byte.name, byte.key, byte.type, byte.bits, byte.description, byte.editFlags, byte.iid ], [ "m", "m", VARTYPE.BYTE, 8, "", 0, null ]);
  assert.deepEqual(byte.chooserTable, chooser);
  assert.equal(byte.getProperty, null);
  assert.equal(byte.setProperty, null);

  assert.deepEqual([ convert(DT.SHORT_1).type, convert(DT.SHORT_1).bits ], [ VARTYPE.SHORT, 16 ]);
  assert.deepEqual([ convert(DT.INT32_1).type, convert(DT.INT32_1).bits ], [ VARTYPE.LONG, 32 ]);
  assert.deepEqual([ convert(DT.UINT32_3).type, convert(DT.UINT32_3).length ], [ VARTYPE.INTARRAY, 3 ]);
  // A FLOAT32 member of several components stays FLOAT, with the whole width as its size.
  assert.deepEqual([ convert(DT.FLOAT32_3).type, convert(DT.FLOAT32_3).length ], [ VARTYPE.FLOAT, 3 ]);
  assert.equal(convert(DT.SHAREDSTRING_1).type, VARTYPE.SHAREDSTRING);
  assert.deepEqual([ convert(DT.MATRIX32_4x4).type, convert(DT.MATRIX32_4x4).length, convert(DT.MATRIX32_4x4).iid ], [ VARTYPE.FLOATARRAY, 16, "Matrix" ]);
  assert.equal(convert(DT.BOOL8_1).type, VARTYPE.BOOL);
  // FLOAT16 has no case: Carbon leaves mType uninitialised.
  assert.equal(convert(DT.FLOAT16_1).type, VARTYPE.INVALID);
});

test("BlueFloat32To16 and BlueFloat16To32 follow Carbon's half conversion (BlueStructureList.cpp:530-652)", () =>
{
  assert.equal(BlueStructureList.blueFloat32To16(1), 0x3c00);
  assert.equal(BlueStructureList.blueFloat32To16(-2), 0xc000);
  assert.equal(BlueStructureList.blueFloat32To16(65504), 0x7bff);
  assert.equal(BlueStructureList.blueFloat32To16(Infinity), 0x7fff);
  assert.equal(BlueStructureList.blueFloat32To16(-Infinity), 0xffff);
  assert.equal(BlueStructureList.blueFloat32To16(-0), 0x8000);
  assert.equal(BlueStructureList.blueFloat32To16(2 ** -24), 0x0001);
  assert.equal(BlueStructureList.blueFloat16To32(0x3c00), 1);
  assert.equal(BlueStructureList.blueFloat16To32(0x0001), 2 ** -24);
  assert.ok(Number.isNaN(BlueStructureList.blueFloat16To32(0x7fff)));
  assert.equal(BlueStructureList.blueFloat16To32(0x7c00), 65536, "quirk: no infinity");
  assert.ok(Object.is(BlueStructureList.blueFloat16To32(0x8000), -0));
});
