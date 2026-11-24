// Carbon's DictReader (blue/src/DictReader.cpp) on the reader base: the cases its source decides, one per test.
import assert from "node:assert/strict";
import test from "node:test";
import { fieldDecorator } from "../../src/global/blueexposure/type.js";
import { type, be, meta } from "../../src/blue/schema/index.js";
import "../../src/blue/index.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { IRootReaderException } from "../../src/blue/format/IRootReaderException.js";
import { InvalidAttributeException } from "../../src/blue/format/InvalidAttributeException.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";

const calls = [];

class DictCarbonChild
{
  value = 0;
  Initialize() { calls.push([ "Initialize", "child", this.value ]); return true; }
}
meta.decorateField(DictCarbonChild, "value", type.int32);
be.define({ name: "DictCarbonChild", interfaces: [ IInitialize ], members: [
  [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
] })(DictCarbonChild);

class DictCarbonOwner
{
  count = 0;
  scale = 1;
  label = "";
  hidden = 0;
  child = null;
  other = null;
  OnModified(name) { calls.push([ "OnModified", name, this.count ]); return true; }
}
meta.decorateField(DictCarbonOwner, "count", type.int32);
meta.decorateField(DictCarbonOwner, "scale", type.float32);
meta.decorateField(DictCarbonOwner, "label", type.string);
meta.decorateField(DictCarbonOwner, "hidden", type.int32);
meta.decorateField(DictCarbonOwner, "child", type.object.ref("DictCarbonChild"));
meta.decorateField(DictCarbonOwner, "other", type.object.ref("DictCarbonOwner"));
be.define({ name: "DictCarbonOwner", interfaces: [ INotify ], members: [
  [ be.ATTR, "count", be.READWRITE | be.PERSIST | be.NOTIFY ],
  [ be.ATTR, "scale", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "label", be.READWRITE | be.PERSIST | be.NOTIFY ],
  [ be.ATTR, "hidden", be.READWRITE ],
  [ be.ATTR, "child", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "other", be.READWRITE | be.PERSIST ]
] })(DictCarbonOwner);

test("CreateObject builds the class the bag names and reads each member (DictReader.cpp:45-97, 157-201)", () =>
{
  const owner = new DictCarbonOwner();
  const made = new DictReader().CreateObject({ _type: "DictCarbonOwner", count: 3, scale: 0.5, label: "a" });
  assert.equal(made.constructor, DictCarbonOwner);
  assert.deepEqual([ made.count, made.scale, made.label ], [ 3, 0.5, "a" ]);
  assert.notEqual(made, owner);
});

test("a bag with no type and no declared class fails, as does an unknown type (:52-69)", () =>
{
  assert.throws(() => new DictReader().CreateObject({ count: 1 }), /Dictionary must have a 'type' item/u);
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonNoSuchClass" }), /not found in the Blue class registry/u);
  assert.throws(() => new DictReader().CreateObject([]), /Expected a dictionary/u);
  assert.equal(new DictReader().CreateObject({ count: 2 }, DictCarbonOwner).count, 2, "ours: the caller's class");
});

test("a key finds a PERSIST member only, unless skipPersistedAttributesOnly clears it (:687-717)", () =>
{
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonOwner", hidden: 4 }), InvalidAttributeException);
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonOwner", nothing: 4 }), /Invalid attribute: nothing/u);
  const reader = DictReader.convertOptionsToCarbon({ skipPersistedAttributesOnly: true });
  assert.equal(reader.CreateObject({ _type: "DictCarbonOwner", hidden: 4 }).hidden, 4);
});

test("a value the member's type refuses fails with the read's context (:228-298, 656-678)", () =>
{
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonOwner", count: "x" }), error =>
    error instanceof IRootReaderException && /CreateObject\(DictCarbonOwner\)\n\tcount\nExpected an int$/u.test(error.message));
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonOwner", label: 7 }), /Expected a string/u, "ours: Carbon's nullptr copy is undefined behaviour (IRootReader.cpp:250-258)");
});

test("OnModified per NOTIFY member in the bag's order; IInitialize gets Initialize and no OnModified (:85-94, 163-169; IRootReader.cpp:115-118)", () =>
{
  calls.length = 0;
  new DictReader().CreateObject({ _type: "DictCarbonOwner", label: "b", scale: 2, count: 5, child: { value: 8 } });
  assert.deepEqual(calls, [ [ "OnModified", "label", 5 ], [ "OnModified", "count", 5 ], [ "Initialize", "child", 8 ] ]);

  calls.length = 0;
  DictReader.convertOptionsToCarbon({ skipInitialize: true }).CreateObject({ _type: "DictCarbonOwner", child: { value: 1 } });
  assert.deepEqual(calls, [], "doInitialize off");
});

test("a pointer member's bag without a type is the member's declared class; null clears it (:395-426)", () =>
{
  const made = new DictReader().CreateObject({ _type: "DictCarbonOwner", child: { value: 6 }, other: null });
  assert.equal(made.child.constructor, DictCarbonChild);
  assert.equal(made.child.value, 6);
  assert.equal(made.other, null);
});

test("_id and _ref share one object, and a cycle reads (ours, for Carbon's anchor map :395-426)", () =>
{
  const made = new DictReader().CreateObject({ _type: "DictCarbonOwner", _id: "root", other: { _ref: "root" } });
  assert.equal(made.other, made);
});

test("an unbound _ref fails the read", () =>
{
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonOwner", other: { _ref: "missing" } }), /Reference to _id 'missing'/u);
});

test("ReadIRoot reads a bag into the object it is given, and refuses another class's bag (:99-155)", () =>
{
  const owner = new DictCarbonOwner();
  DictReader.convertOptionsToCarbon({ skipInitialize: true }).ReadIRoot(owner, { count: 9 });
  assert.equal(owner.count, 9);
  assert.throws(() => new DictReader().ReadIRoot(owner, { _type: "DictCarbonChild" }), /Expected type 'DictCarbonOwner' but got object of type 'DictCarbonChild'/u);
});

test("metadata holds strings only (:203-226)", () =>
{
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonOwner", __bluemetadata__: { a: 1 } }), /Expected strings in metadata/u);
});

class DictCarbonSmall
{
  small = 0;
  word = 0;
}
meta.decorateField(DictCarbonSmall, "small", type.uint8);
meta.decorateField(DictCarbonSmall, "word", type.uint16);
be.define({ name: "DictCarbonSmall", members: [
  [ be.ATTR, "small", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "word", be.READWRITE | be.PERSIST ]
] })(DictCarbonSmall);

test("the dict path extracts as BlueExtractArgument does: a uint8 refuses 256, a uint16 keeps its low byte (CE-257)", () =>
{
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonSmall", small: 256 }), /Expected an int/u);
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonSmall", word: 65536 }), /Expected an int/u);
  const made = new DictReader().CreateObject({ _type: "DictCarbonSmall", small: 255, word: 300 });
  assert.deepEqual([ made.small, made.word ], [ 255, 44 ], "Bug (BlueExtractArgument.cpp:382-400; CE-257)");
});

// A record laid out by meta.struct alone, with no row (as Tr2TimelineEntry), and one whose row lacks PERSIST (as
// Tr2UpscalingTechniqueInfo): Carbon reads each field from the list's BlueStructureDefinition (:559-652).
class DictCarbonEntry
{
  startTime = 0;
  trackID = 0;
}
meta.decorateField(DictCarbonEntry, "startTime", meta.struct.FLOAT32_1(0));
meta.decorateField(DictCarbonEntry, "trackID", meta.struct.UINT32_1(4));
meta.struct.define({ size: 8 })(DictCarbonEntry);
meta.define(DictCarbonEntry, { name: "DictCarbonEntry" });

class DictCarbonInfo
{
  technique = 0;
}
meta.decorateField(DictCarbonInfo, "technique", meta.struct.UINT32_1(0));
meta.struct.define({ size: 4 })(DictCarbonInfo);
meta.define(DictCarbonInfo, { name: "DictCarbonInfo", members: [ [ meta.ATTR, "technique", meta.READWRITE ] ] });

class DictCarbonRecords
{
  entries = [];
  infos = [];
  callback = null;
}
meta.decorateField(DictCarbonRecords, "entries", type.structList("DictCarbonEntry"));
meta.decorateField(DictCarbonRecords, "infos", type.structList("DictCarbonInfo"));
meta.decorateField(DictCarbonRecords, "callback", type.scriptCallback);
be.define({ name: "DictCarbonRecords", members: [
  [ be.ATTR, "entries", be.PERSIST ],
  [ be.ATTR, "infos", be.PERSIST ],
  [ be.ATTR, "callback", be.READWRITE ]
] })(DictCarbonRecords);

test("a structure list reads each field from the list's structure definition, with no row and no PERSIST test (:559-652)", () =>
{
  const made = new DictReader().CreateObject({ _type: "DictCarbonRecords", entries: [ { startTime: 1.5, trackID: 3 } ], infos: [ { technique: 2 } ] });
  assert.deepEqual([ made.entries[0].startTime, made.entries[0].trackID, made.infos[0].technique ], [ 1.5, 3, 2 ]);
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonRecords", entries: [ { endTime: 1 } ] }), /Invalid attribute: endTime/u);
});

test("a SCRIPTCALLBACK member has no handler, so the read fails (IRootReader.cpp:22-43, 90-98)", () =>
{
  const reader = DictReader.convertOptionsToCarbon({ skipPersistedAttributesOnly: true });
  assert.throws(() => reader.CreateObject({ _type: "DictCarbonRecords", callback: () => {} }), /Invalid attribute type: callback/u);
});

class DictCarbonStrings
{
  text = "";
  wide = "";
  shared = "";
  sharedWide = "";
  path = "";
}
meta.decorateField(DictCarbonStrings, "text", type.string);
meta.decorateField(DictCarbonStrings, "wide", type.wstring);
meta.decorateField(DictCarbonStrings, "shared", fieldDecorator("type", { kind: "sharedString" }));
meta.decorateField(DictCarbonStrings, "sharedWide", fieldDecorator("type", { kind: "sharedStringW" }));
meta.decorateField(DictCarbonStrings, "path", type.path);
be.define({ name: "DictCarbonStrings", members: [
  [ be.ATTR, "text", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "wide", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "shared", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "sharedWide", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "path", be.READWRITE | be.PERSIST ]
] })(DictCarbonStrings);

test("dictionary STDSTRING and SHAREDSTRING lose embedded NUL suffixes (CE-258)", () =>
{
  const made = new DictReader().CreateObject({
    _type: "DictCarbonStrings", text: "a\0tail", shared: "b\0tail"
  });
  assert.deepEqual([ made.text, made.shared ], [ "a", "b" ]);
  assert.throws(() => new DictReader().CreateObject({ _type: "DictCarbonStrings", path: "valid\0tail" }), /Expected a string/u);
});

test("wide dictionary strings retain current behavior pending donor NUL handling", () =>
{
  const made = new DictReader().CreateObject({
    _type: "DictCarbonStrings", wide: "α\0tail", sharedWide: "b\0tail"
  });
  assert.deepEqual([ made.wide, made.sharedWide ], [ "α\0tail", "b\0tail" ], "retained behavior, not Carbon parity");
});
