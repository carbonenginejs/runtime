import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, meta, type } from "../../npm/dist/blue/schema/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { IInitialize } from "../../npm/dist/blue/exposure/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/INotify.js";
import { ICustomPersist } from "../../npm/dist/blue/exposure/ICustomPersist.js";
import { IBlueObjectProxy } from "../../npm/dist/blue/interfaces/IBlueObjectProxy.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { IListNotify } from "../../npm/dist/blue/exposure/IListNotify.js";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { BLUELISTEVENT } from "../../npm/dist/global/consts/blue.js";
import { BeObjectMetadata } from "../../npm/dist/blue/services/BlueObjectMetadata.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

// Importing Blue (blue/index.js) installs Blue's metadata store on the graph; this test loads Blue's modules one by one.
CjsGraph.setMetadataStore(BeObjectMetadata);

const be = CjsSchema.exposure;

let serial = 0;
/**
 * Defines a test class: each field typed with its decorators and mapped by a Carbon row, with the rest of its bag.
 *
 * @param {Function} Constructor The class.
 * @param {Object<string, Function|Function[]>} fields Each field's type decorators.
 * @param {object} [extra] More of the bag (interfaces, or members that replace the fields' rows).
 * @returns {string} The registered name.
 */
function register(Constructor, fields, extra = {})
{
  // Carbon exposure rows (MAP_ATTRIBUTE): only exposed members are in the member table the reader walks. A binary
  // member's row is MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK (BlueExposureMacros.h:157-161), given as extra.binary.
  const members = [];
  for (const [ key, declared ] of Object.entries(fields))
  {
    const decorators = Array.isArray(declared) ? declared : [ declared ];
    meta.decorateField(Constructor, key, ...decorators);
    members.push(extra.binary === key ? [ be.ATTR_BINARY, key ] : [ be.ATTR, key, be.READWRITE | be.PERSIST ]);
  }
  delete extra.binary;
  meta.define(Constructor, { name: "YamlReaderTest" + ++serial, members, ...extra });
  return getRegisteredClassName(Constructor);
}
const read = text => new YamlReader().CreateObjectFromString(text);
const stream = text => {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return { Read(buffer, size) {
    const count = Math.min(size, bytes.length - offset);
    buffer.set(bytes.subarray(offset, offset + count)); offset += count; return count;
  } };
};

test("Blue exposes native reader settings without persisting them", () => {
  assert.equal(getRegisteredClassName(YamlReader), "YamlReader");
  const reader = new YamlReader();
  assert.equal(reader._isStrict, false);
  assert.equal(reader._doInitialize, true);
  const members = memberRows(YamlReader);
  const strict = members.find(field => field.name === "isStrict");
  const initialize = members.find(field => field.name === "doInitialize");
  assert.equal(strict.key, "_isStrict");
  assert.equal(initialize.key, "_doInitialize");
  assert.equal(carbonTypeOfEntry(strict).kind, "boolean");
});

test("donor scalar conversions use declarations and retain int64 and float precision", () => {
  class Root { f = 0; d = 0; i = 0; u = 0; big = 0n; unsigned = 0n; flag = true; text = ""; }
  const name = register(Root, { f: type.float32, d: type.float64, i: type.int32, u: type.uint32,
    big: type.int64, unsigned: type.uint64, flag: type.boolean, text: type.string });
  const result = read(`type: ${name}
f: 0.123456789123
d: 0.123456789123
i: 12garbage
u: -1
big: 9223372036854775807
unsigned: 18446744073709551615
flag: true
text: 00012
`);
  assert.equal(result.f, Math.fround(0.123456789123));
  assert.equal(result.d, 0.123456789123);
  assert.equal(result.i, 12);
  assert.equal(result.u, 4294967295);
  assert.equal(result.big, 9223372036854775807n);
  assert.equal(result.unsigned, 18446744073709551615n);
  assert.equal(result.flag, false, "YamlReader.cpp:540: bool uses atoi, not YAML boolean inference");
  assert.equal(result.text, "00012");
});

test("reads all metadata into the side table; values export preserves the metadata", () => {
  class Root { value = 0; }
  const name = register(Root, { value: type.int32 });
  const object = read(`type: ${name}\n__bluemetadata__:\n  unknown: "keep this"\n  nodePosition: "1,2"\nvalue: 4\n`);
  assert.equal(BeObjectMetadata.Get(object, "unknown"), "keep this");
  assert.equal(Object.hasOwn(object, "__bluemetadata__"), false);
  const values = CjsGraph.get(object, { full: true, persistOnly: false, typeTags: true });
  assert.equal(values.value, 4);
  assert.equal(values.__bluemetadata__.unknown, "keep this");
  const text = new YamlWriter().WriteObjectToString(object);
  assert.doesNotMatch(text, /unknown/);
  assert.match(text, /nodePosition/);
});

test("backward aliases have no 100-alias cap; native forward/self references fail", () => {
  class Leaf { value = 0; }
  const leaf = register(Leaf, { value: type.int32 });
  class Root { items = []; self = null; }
  const root = register(Root, { items: type.array({ kind: "rootRef" }), self: type.rootRef() });
  const text = `type: ${root}\nitems:\n- &shared {type: ${leaf}, value: 9}\n` + "- *shared\n".repeat(727);
  const object = read(text);
  assert.equal(object.items.length, 728);
  assert.ok(object.items.every(item => item === object.items[0]));
  assert.throws(() => read(`&self {type: ${root}, self: *self}`), /hasn't been previously defined/);
  assert.throws(() => read(`type: ${root}\nself: *missing`), /hasn't been previously defined/);
});

test("native anchor identifier compares only the first eight bytes", () => {
  class Leaf { value = 0; }
  const leaf = register(Leaf, { value: type.int32 });
  class Root { a = null; b = null; c = null; }
  const root = register(Root, { a: type.rootRef(), b: type.rootRef(), c: type.rootRef() });
  const result = read(`type: ${root}\na: &abcdefgh1 {type: ${leaf}, value: 1}\nb: &abcdefgh2 {type: ${leaf}, value: 2}\nc: *abcdefgh1\n`);
  assert.equal(result.c, result.b, "YamlReader.cpp:938-945 truncates anchors");
});

test("Initialize runs child before parent and suppresses mapped member notifications", () => {
  const calls = [];
  class Root { value = 0; child = null; Initialize() { calls.push(this.value); } OnModified() { calls.push("notify"); } }
  const name = register(Root, { value: type.int32, child: type.rootRef() }, { interfaces: [ IInitialize, INotify ] });
  const text = `type: ${name}\nvalue: 1\nchild: {type: ${name}, value: 2}`;
  read(text);
  assert.deepEqual(calls, [2, 1]);
  calls.length = 0;
  const reader = new YamlReader();
  reader.SetDoInitialize(false);
  reader.CreateObjectFromString(text);
  assert.deepEqual(calls, []);
});

test("float arrays preserve storage and short tails, accept legacy vectors and reject overflow", () => {
  class Root { v = new Float32Array([7, 8, 9]); q = new Float32Array(4); }
  const name = register(Root, { v: type.vec3, q: type.quat });
  const object = read(`type: ${name}\nv: [0.1]\nq: {type: TriQuaternion, x: 0.5}`);
  assert.deepEqual(object.v, new Float32Array([0.1, 8, 9]));
  assert.deepEqual(object.q, new Float32Array([0.5, 0, 0, 1]));
  assert.throws(() => read(`type: ${name}\nv: [1, 2, 3, 4]`), /SEQUENCE_END/);
});

test("layout match appends typed rows; mismatch consumes rows but preserves existing list", () => {
  class Row { time = 0; value = 0; }
  meta.decorateField(Row, "time", meta.struct.FLOAT32_1(0));
  meta.decorateField(Row, "value", meta.struct.UINT32_1(4));
  meta.struct.define({ size: 8 })(Row);
  meta.define(Row, { name: "YamlReaderRow" });
  class Root { rows = [new Row()]; tail = 0; }
  const name = register(Root, { rows: type.structList("YamlReaderRow"), tail: type.int32 });
  const text = `type: ${name}\nrows:\n  structure: [[time, 4, 0], [value, 10, 4]]\n  items: [[0.1, 4294967295]]\ntail: 7`;
  const object = read(text);
  assert.equal(object.rows.length, 2);
  assert.equal(object.rows[1].time, Math.fround(0.1));
  assert.equal(object.rows[1].value, 4294967295);
  const mismatch = read(text.replace("[value, 10, 4]", "[value, 10, 8]"));
  assert.equal(mismatch.rows.length, 1);
  assert.equal(mismatch.tail, 7);
});

test("a structure-list row's vector field is read into the typed array its constructor made", () => {
  const made = [];
  class Row { scale = new Float32Array([ 1, 1, 1 ]); constructor() { made.push(this.scale); } }
  meta.decorateField(Row, "scale", meta.struct.FLOAT32_3(0));
  meta.struct.define({ size: 12 })(Row);
  meta.define(Row, { name: "YamlReaderVectorRow" });
  class Root { rows = []; }
  const name = register(Root, { rows: type.structList("YamlReaderVectorRow") });
  const object = read(`type: ${name}\nrows:\n  structure: [[scale, 68, 0]]\n  items: [[[2, 3, 4]], [[5, 6, 7]]]`);
  assert.equal(object.rows.length, 2);
  assert.deepEqual(object.rows.map(row => Array.from(row.scale)), [ [ 2, 3, 4 ], [ 5, 6, 7 ] ]);
  assert.deepEqual(object.rows.map(row => made.includes(row.scale)), [ true, true ], "no second array per row");
});

test("custom binary persistence receives allocated storage and decoded used size", () => {
  class Root {
    binary = new Uint8Array(0);
    AllocateReadBuffer(_name, size) { return new Uint8Array(size); }
    SetBufferAndSize(_name, bytes, size) { this.binary = bytes.subarray(0, size); }
  }
  const name = register(Root, { binary: type.uint8Array }, { interfaces: [ ICustomPersist ], binary: "binary" });
  assert.deepEqual(read(`type: ${name}\nbinary: AQI=`).binary, new Uint8Array([1, 2]));
  assert.deepEqual(read(`type: ${name}\nbinary: "!!!!"`).binary, new Uint8Array(3));
});

test("cache builds independent objects and resets completed anchors", () => {
  class Root { value = 0; }
  const name = register(Root, { value: type.int32 });
  const reader = new YamlReader();
  assert.equal(reader.ReadForCachingFromStream(stream(`&root {type: ${name}, value: 8}`)), true);
  const first = reader.CreateObject(0, null), second = reader.CreateObjectWithYield(0, null);
  assert.notEqual(first, second);
  assert.equal(first.value, 8);
  assert.equal(second.value, 8);
  assert.equal(reader.IsMemoryUsageKnown(), true);
  assert.ok(reader.GetMemoryUsage() > 128);
});

test("unknown classes warn to null, strict mode fails, and errors carry filename", () => {
  const reader = new YamlReader();
  reader.SetFileName("test.red");
  assert.equal(reader.ReadFromStream(stream("type: MissingReaderTestType")), null);
  reader._isStrict = true;
  assert.equal(reader.ReadFromStream(stream("type: MissingReaderTestType")), null);
  assert.match(reader.GetErrorMessage(), /test.red.*not found/);
  assert.throws(() => read("value: 1"), /Type of object is not specified/);
});

test("donor unknown scalar member recovery leaves its value on the cursor", () => {
  class Root { value = 0; }
  const name = register(Root, { value: type.int32 });
  // :1372 only warns: "value" becomes the next member name and consumes 9.
  const object = read(`type: ${name}\nunknown: value\n9: 5`);
  assert.equal(object.value, 9);
});

test("persisted script-read-only storage is restored by native readers", () => {
  class Root { value = 1; }
  meta.decorateField(Root, "value", type.int32);
  const name = register(Root, {}, { members: [
    [ be.ATTR, "value", be.READ | be.PERSIST ]
  ] });
  assert.equal(read(`type: ${name}\nvalue: 8`).value, 8);
});

test("typed pointers use exposed interfaces rather than inheritance alone", () => {
  class Leaf { value = 0; }
  const leaf = register(Leaf, { value: type.int32 });
  class Root { child = null; }
  const root = register(Root, { child: type.rootRef(leaf) });
  assert.throws(() => read(`type: ${root}\nchild: {type: ${leaf}, value: 8}`), /Incorrect type for member/);
  // Its own interface table, IRoot and then the class (BlueExposureMacrosPython.h:31-42).
  class Exposed { value = 0; }
  const exposed = register(Exposed, { value: type.int32 }, { interfaces: [ Exposed ] });
  class Owner { child = null; }
  const owner = register(Owner, { child: type.rootRef(exposed) });
  assert.equal(read(`type: ${owner}\nchild: {type: ${exposed}, value: 8}`).child.value, 8);
});

test("cached proxies retain builders and inner markers without eager construction", () => {
  let constructed = 0;
  class Leaf { value = 0; constructor() { ++constructed; } }
  const leaf = register(Leaf, { value: type.int32 });
  class Proxy {
    builder = null; marker = -1;
    SetBuilder(builder, marker) { this.builder = builder; this.marker = marker; }
  }
  const proxy = register(Proxy, {}, { interfaces: [ IBlueObjectProxy ] });
  const reader = new YamlReader();
  assert.equal(reader.ReadForCachingFromStream(stream(`type: ${proxy}\nobject: {type: ${leaf}, value: 7}`)), true);
  const object = reader.CreateObject(0, null);
  assert.equal(constructed, 0);
  assert.equal(object.builder, reader);
  assert.equal(object.builder.CreateObject(object.marker, object).value, 7);
  assert.equal(constructed, 1);
});

test("native IList drops null entries and restores its observer after successful loading", () => {
  class Leaf {}
  const leaf = register(Leaf, {}, { interfaces: [ IRoot ] });
  const events = [];
  class Observer extends IListNotify { OnListModified(event) { events.push(event); } }
  meta.define(Observer, { name: "YamlReaderListObserver", interfaces: [ IListNotify ] });
  const observer = new Observer();
  class Root {
    items = new BlueList(IRoot);
    constructor() { this.items.SetNotify(observer); }
  }
  const root = register(Root, { items: type.list("IRoot") });
  const object = read(`type: ${root}\nitems: [null, {type: ${leaf}}, ~]`);
  assert.equal(object.items.GetSize(), 1);
  assert.equal(events.at(-1), BLUELISTEVENT.BELIST_LOADFINISHED);
  const info = {};
  object.items.GetInfo(info);
  assert.equal(info.notify, observer);
});

test("half storage reproduces native infinity spelling and exact ties", () => {
  const scalar = text => {
    const reader = new YamlReader();
    reader._LoadEvents(text);
    reader._GetNextEvent(); // stream start
    reader._GetNextEvent(); // document start
    return reader._ReadFloat16();
  };
  assert.equal(scalar("1.0"), 0x3c00);
  assert.equal(scalar("-0"), 0x8000);
  assert.equal(scalar("1.00048828125"), 0x3c00);
  assert.equal(scalar("inf"), 0x7fff, "BlueStructureList.cpp:570-579");
  assert.equal(scalar("-inf"), 0xffff);
});

test("ReadFromStream retains native anchor state across calls, unlike cached CreateObject", () => {
  class Leaf { value = 0; }
  const leaf = register(Leaf, { value: type.int32 });
  class Root { child = null; }
  const root = register(Root, { child: type.rootRef() });
  const reader = new YamlReader();
  const first = reader.CreateObjectFromString(`&previous {type: ${leaf}, value: 9}`);
  const next = reader.CreateObjectFromString(`type: ${root}\nchild: *previous`);
  assert.equal(next.child, first, "YamlReader.cpp:107-155 never clears m_anchorClassMap");
});

test("explicit scalar tags retain libyaml text before declared conversion", () => {
  class Root { flag = true; text = ""; value = 0; }
  const name = register(Root, { flag: type.boolean, text: type.string, value: type.int32 });
  const root = read(`type: ${name}\nflag: !!bool true\ntext: !!int 0012\nvalue: !!float 12.75\n`);
  assert.equal(root.flag, false, "native bool uses atoi on the spelling true");
  assert.equal(root.text, "0012");
  assert.equal(root.value, 12);
});

test("binary decoding writes bytes into a bounded wider typed allocation", () => {
  class Root {
    binary = new Uint32Array(0);
    storage = new Uint32Array(8);
    allocated = null;
    AllocateReadBuffer(_name, size) {
      this.storage.fill(0xdeadbeef);
      this.allocated = this.storage.subarray(1, 1 + Math.floor(size / 4));
      return this.allocated;
    }
    SetBufferAndSize(_name, buffer, size) {
      assert.equal(buffer, this.allocated);
      assert.equal(size, 8);
      this.binary = buffer.subarray(0, size / 4);
    }
  }
  const name = register(Root, { binary: type.uint32Array }, { interfaces: [ ICustomPersist ], binary: "binary" });
  const root = read(`type: ${name}\nbinary: !!binary AQAAAAIAAAA=\n`);
  assert.deepEqual(root.binary, new Uint32Array([1, 2]));
  assert.equal(root.storage[0], 0xdeadbeef);
  assert.equal(root.storage[3], 0xdeadbeef);
});

test("initialization follows the requested IID registration through removal and restoration", () => {
  class Root { initialized = 0; Initialize() { this.initialized++; return true; } }
  const name = register(Root, {}, { interfaces: [ IInitialize ] });
  const text = `type: ${name}\n`;
  const classes = new BlueClasses();
  const registration = classes.GetClassRegistration("IInitialize");
  assert.equal(registration.type, IInitialize);
  assert.equal(read(text).initialized, 1);

  try {
    classes.UnregisterClasses([ { name: "IInitialize" } ]);
    assert.equal(classes.GetClassRegistration("IInitialize"), null);
    assert.equal(classes.QueryThisInterface(new Root(), IInitialize, Root, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
    assert.equal(read(text).initialized, 0);
  } finally {
    classes.RegisterClasses([ registration ]);
  }

  assert.deepEqual(classes.GetClassRegistration("IInitialize"), registration);
  assert.equal(registration.classInfo.createFn, registration.createFn);
  assert.equal(read(text).initialized, 1);
});
