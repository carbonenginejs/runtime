import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { GRAPH_TRAITS, VARTYPE } from "../../npm/dist/blue/exposure/graph/index.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { BlueVariable } from "../../npm/dist/blue/exposure/BlueVariable.js";
import { memberFacts } from "../../npm/dist/blue/exposure/type.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { blue } from "../../npm/dist/blue/index.js";

/** The row a typed field of a type makes, with its BlueVariable. */
const member = type => VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: type }, "value") });

/** Writes a value into a fresh holder through its row's ConvertFromValues: whether it was taken, and what is held. */
function write(type, value, stored = null)
{
  const entry = member(type), holder = { value: stored };
  const ok = entry.variable.ConvertFromValues(entry, holder, "value", value);
  return { ok, value: holder.value };
}

/** Whether a row's ConvertFromValues takes a value, converted into a scratch holder. */
const valid = (value, entry) => entry.variable.ConvertFromValues(entry, { value: null }, "value", value);

test("the table is data: every name has a storage kind, and the math names are lengths", () =>
{
  for (const [ name, entry ] of Object.entries(GRAPH_TRAITS))
  {
    assert.ok(Object.values(VARTYPE).includes(entry.storage), `${name} storage`);
  }

  const vector = member("vec3"), colour = member("color"), matrix = member("mat4");
  assert.deepEqual([ vector.length, colour.length, matrix.length ], [ 3, 4, 16 ]);
  assert.equal(vector.type, VARTYPE.FLOATARRAY);
  assert.equal(member("float32").type, VARTYPE.FLOAT);
  assert.equal(member("uint8").type, VARTYPE.BYTE);
  assert.equal(member("int16").type, VARTYPE.SHORT);
  assert.equal(member("uint32").type, VARTYPE.ULONG);
  assert.equal(member("rootWeak").type, VARTYPE.IROOTWEAKREF);
});

test("a compiled member is one flat shape, whatever its type", () =>
{
  const keys = Object.keys(member("float32"));

  for (const type of [ "vec3", "int8", "string", "rootRef", "list" ]) assert.deepEqual(Object.keys(member(type)), keys);
  assert.deepEqual(Object.keys(VarEntry.create__TypedMember(Object, "value", { role: "member" })), keys, "no type is the same shape");
});

test("a callback is held by reference and equal only to itself (ConvertFromPython<SCRIPTCALLBACK>, BlueVariable.cpp:998-1002)", () =>
{
  // Be::SCRIPTCALLBACK is 33 (blueexposure/include/BlueTypes.h:247).
  assert.equal(member("scriptCallback").type, VARTYPE.SCRIPTCALLBACK);

  for (const kind of [ "scriptCallback" ])
  {
    const row = member(kind), holder = { value: null }, callback = () => 1;

    assert.equal(row.variable.AreEqual(row, holder.value, callback), false, "a new object is a change");
    assert.equal(row.variable.ConvertFromValues(row, holder, "value", callback), true);
    assert.equal(row.variable.ConvertToValues(row, holder.value), callback);
    assert.equal(row.variable.AreEqual(row, holder.value, callback), true, "the same object again is no change");
    assert.equal(row.variable.AreEqual(row, callback, callback), true);
    assert.equal(row.variable.AreEqual(row, callback, () => 1), false);
    assert.equal(valid(null, row), true);
    row.variable.ConvertFromValues(row, holder, "value", null);
    assert.equal(holder.value, null);
  }
});

test("every operation on a PYOBJECTPTR member throws: no member may hold a Python object pointer", () =>
{
  // Be::PYOBJECTPTR is 11 (blueexposure/include/BlueTypes.h:230); no type kind declares one.
  assert.equal(Object.hasOwn(GRAPH_TRAITS, "jsObject"), false);
  assert.equal(Object.hasOwn(GRAPH_TRAITS, "pyObject"), false);
  const variable = BlueVariable.getBlueVariableFromVarType(VARTYPE.PYOBJECTPTR), row = { type: VARTYPE.PYOBJECTPTR };
  for (const method of [ "AreEqual", "ConvertFromValues", "ConvertToValues", "Copy", "ConvertFromCarbon", "ConvertToCarbon",
    "ConvertFromJSON", "ConvertToJSON" ])
    assert.throws(() => variable[method](row, {}, "value", {}), /PYOBJECTPTR/, method);
});

test("a compiled member is Carbon's row: its VARTYPE is type, with no type-name field, and no index is -1", () =>
{
  const row = member("vec3");

  assert.equal(row.constructor, VarEntry);
  assert.equal("kind" in row, false);
  assert.equal(row.type, VARTYPE.FLOATARRAY);
  assert.equal(row.length, 3);
  assert.equal(row.key, "value");
  assert.equal(row.index, -1, "a typed member is the whole member; an element row is a bag's ATTR_INDEX line (schema-declarations)");
});

test("an edge type is a list of the one declared class name, and empty is dynamic", () =>
{
  const reference = className => VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: "rootRef", className }, "value") });

  assert.deepEqual(member("rootRef").edgeType, []);
  assert.deepEqual(reference("First").edgeType, [ "First" ]);
  assert.equal(member("float32").edgeType.length, 0);
});

test("a derived row replaces the base's row of its name", () =>
{
  class Base { shared = 0; quiet = 0; }
  class Derived extends Base { own = 0; }

  meta.decorateField(Base, "base", type.float32);
  meta.decorateField(Base, "quiet", type.float32);
  meta.define({
    name: "PersistBase",
    members: [
      [ meta.ATTR, "shared", meta.READWRITE | meta.PERSIST, "base" ],
      [ meta.ATTR, "quiet", meta.READWRITE ]
    ]
  })(Base);
  meta.decorateField(Derived, "derived", type.float32);
  // A resource member: its row does not persist.
  meta.decorateField(Derived, "skipped", type.resource());
  meta.define({
    name: "PersistDerived",
    chainTo: Base,
    members: [
      [ meta.ATTR, "shared", meta.READWRITE | meta.PERSIST, "derived" ],
      [ meta.ATTR, "skipped", meta.NONE ]
    ]
  })(Derived);

  const info = ClassInfo.exposeToBlue(Derived), { compiled } = info, ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
  assert.equal(info.GetEntry("shared", ClassInfo.allEditFlags, ALL).key, "derived");
  assert.equal(info.GetEntry("quiet", ClassInfo.allEditFlags, ALL).editFlags, EDITFLAGS.READWRITE);
  assert.equal(info.GetEntry("skipped", ClassInfo.allEditFlags, ALL).editFlags, EDITFLAGS.NONE);
  assert.deepEqual(Object.keys(compiled).sort(), [ "bases", "chain", "interfaces", "ownMembers", "teardown" ], "the rows, their exposure chain, the cast closures and the teardown");
});

test("floating-point members take NaN and Infinity as numbers, and no string (BlueExtractFloat)", () =>
{
  for (const type of [ "float32", "float64" ])
  {
    const entry = member(type);
    assert.equal(valid(1.5, entry), true);
    for (const good of [ NaN, Infinity, -Infinity ]) assert.equal(valid(good, entry), true, `${type} ${good}`);
    for (const bad of [ "NaN", "Infinity", "-Infinity", "nan", "inf", "1", "" ]) assert.equal(valid(bad, entry), false, `${type} ${bad}`);
  }

  for (const type of [ "vec3", "vec3d" ])
  {
    const entry = member(type);
    assert.equal(valid([ 1, NaN, 3 ], entry), true);
    assert.equal(valid(new Float32Array([ 1, NaN, 3 ]), entry), true);
    assert.equal(valid([ 1, "NaN", 3 ], entry), false, `${type} refuses a string`);
  }

  assert.equal(valid("NaN", member("int32")), false, "an integer member takes no string");

  class Holder { weight = 1; position = new Float32Array(3); }
  meta.decorateField(Holder, "weight", type.float32);
  meta.decorateField(Holder, "position", type.vec3);
  meta.define({
    name: "FiniteHolder",
    members: [
      [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "position", meta.READWRITE | meta.PERSIST ]
    ]
  })(Holder);

  const set = new Holder();
  blue.classes.graph.SetValues(set, { weight: NaN, position: [ 0, Infinity, 0 ] });
  assert.ok(Number.isNaN(set.weight));
  assert.equal(set.position[1], Infinity);
  assert.equal(blue.classes.graph.ClassFrom(Holder, { weight: -Infinity }).weight, -Infinity);
  assert.throws(() => blue.classes.graph.SetValues(new Holder(), { weight: "NaN" }), /weight refuses NaN/);
});

test("a live float array takes a non-finite element over a finite one, and back, in both widths", () =>
{
  class Live { v = new Float32Array(3); d = new Float64Array(3); }
  meta.decorateField(Live, "v", type.vec3);
  meta.decorateField(Live, "d", type.vec3d);
  meta.define({
    name: "NonFiniteLive",
    members: [
      [ meta.ATTR, "v", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "d", meta.READWRITE | meta.PERSIST ]
    ]
  })(Live);

  for (const key of [ "v", "d" ])
  {
    for (const incoming of [ NaN, Infinity, -Infinity ])
    {
      const object = new Live();
      // Values compare what is held exactly, so a non-finite element differs from a finite one, both ways.
      blue.classes.graph.SetValues(object, { [key]: [ 0, incoming, 0 ] });
      assert.equal(Object.is(object[key][1], Number(incoming)), true, `${key} holds ${incoming}`);

      blue.classes.graph.SetValues(object, { [key]: [ 0, 0, 0 ] });
      assert.equal(object[key][1], 0, `${key} 0 over ${incoming}`);
    }
  }
});

test("get writes a non-finite number as the number itself, and from reads it back", () =>
{
  class Stored { weight = 1; twice = 2; position = new Float32Array(3); wide = new Float64Array(3); }
  meta.decorateField(Stored, "weight", type.float32);
  meta.decorateField(Stored, "twice", type.float64);
  meta.decorateField(Stored, "position", type.vec3);
  meta.decorateField(Stored, "wide", type.vec3d);
  meta.define({
    name: "FiniteStored",
    members: [
      [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "twice", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "position", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "wide", meta.READWRITE | meta.PERSIST ]
    ]
  })(Stored);

  assert.deepEqual(blue.classes.graph.GetValues(new Stored()), { _type: "FiniteStored", weight: 1, twice: 2, position: [ 0, 0, 0 ], wide: [ 0, 0, 0 ] });

  const object = Object.assign(new Stored(), { weight: NaN, twice: Infinity });
  object.position[1] = NaN;
  object.wide[2] = -Infinity;
  const values = blue.classes.graph.GetValues(object);
  assert.deepEqual(values, { _type: "FiniteStored", weight: NaN, twice: Infinity, position: [ 0, NaN, 0 ], wide: [ 0, 0, -Infinity ] });

  const back = blue.classes.graph.ClassFrom(Stored, values);
  assert.ok(Number.isNaN(back.weight));
  assert.equal(back.twice, Infinity);
  assert.ok(Number.isNaN(back.position[1]));
  assert.equal(back.wide[2], -Infinity);
});

test("integers convert as Carbon's do: LONG and ULONG check their range, BYTE and SHORT cast to their width", () =>
{
  const cases = [ [ "int8", Int8Array ], [ "uint8", Uint8Array ], [ "int16", Int16Array ], [ "uint16", Uint16Array ], [ "int32", Int32Array ], [ "uint32", Uint32Array ] ];
  // BlueExtractInt and BlueExtractUInt refuse an int out of range (BlueExtractArgument.cpp:68-125); BYTE and SHORT
  // cast with no check (BlueVariable.cpp:945-953, 974-982). The deleted handlers wrapped LONG and ULONG too.
  const refused = (type, value) => (type === "int32" && (value > 0x7FFFFFFF || value < -0x80000000)) || (type === "uint32" && (value > 0xFFFFFFFF || value < 0));

  for (const [ type, ctor ] of cases)
  {
    for (const value of [ 0, 1, -1, 127, 128, 255, 256, 32767, 32768, 65535, 65536, 2147483647, 2147483648, 4294967295 ])
    {
      if (refused(type, value)) assert.equal(write(type, value).ok, false, `${type} ${value}`);
      else assert.equal(write(type, value).value, new ctor([ value ])[0], `${type} ${value}`);
    }

    const entry = member(type), limit = new ctor([ -1 ])[0];
    assert.equal(valid(limit, entry), true);
    assert.equal(valid(1.5, entry), false);
    assert.equal(valid("1", entry), false);
  }

  assert.equal(valid(256, member("uint8")), true, "BYTE casts any int");
  assert.equal(valid(2 ** 31, member("int32")), false, "LONG checks its range");
});

test("64-bit members keep BigInt precision, take safe integers and raw word pairs, and refuse one out of range", () =>
{
  const signed = member("int64"), unsigned = member("uint64");

  // An int out of the type's range is refused, as PyLong_AsLongLong overflows (BlueVariable.cpp:510-527, 550-568); the deleted
  // handler wrapped it.
  assert.equal(write("int64", 2n ** 63n).ok, false);
  assert.equal(write("uint64", -1n).ok, false);
  assert.equal(write("int64", 42).value, 42, "a safe integer stays as given, so reader-built objects agree");
  assert.equal(write("uint64", [ 1, 2 ]).value, (1n << 32n) | 2n);
  assert.equal(write("uint64", [ -1, -1 ]).value, 2n ** 64n - 1n);

  assert.equal(valid(2n ** 63n - 1n, signed), true);
  assert.equal(valid(2n ** 63n, signed), false);
  assert.equal(valid(-1n, unsigned), false);
  assert.equal(valid(-1, unsigned), false);
  assert.equal(valid("123", signed), true);
  assert.equal(valid("1.5", signed), false);
  assert.equal(valid([ 1, 2 ], signed), true);
  assert.equal(valid([ 1 ], signed), false);
  assert.equal(signed.variable.AreEqual(signed, 5, 5n), true);
});

test("AreEqual has Carbon's tolerance", () =>
{
  const float = member("float32"), double = member("float64");

  assert.equal(float.variable.AreEqual(float, 0, Math.fround(1e-7)), true);
  assert.equal(double.variable.AreEqual(double, 0, 1e-13), true);
  assert.equal(double.variable.AreEqual(double, 0, 1e-11), false);
  assert.equal(float.variable.AreEqual(float, -0, 0), true);
  assert.equal(float.variable.AreEqual(float, NaN, NaN), false, "NaN never equals itself within a tolerance");
});

test("arrays take plain and typed input, keep fixed storage and resize only a variable length", () =>
{
  const vector = member("vec3"), holder = { value: new Float32Array(3) }, { value: stored } = holder;

  assert.equal(vector.variable.AreEqual(vector, holder.value, [ 1, 2, 3 ]), false);
  assert.equal(vector.variable.ConvertFromValues(vector, holder, "value", [ 1, 2, 3 ]), true);
  assert.equal(holder.value, stored, "fixed storage keeps its identity");
  assert.equal(vector.variable.AreEqual(vector, holder.value, new Float64Array([ 1, 2, 3 ])), true);
  assert.equal(vector.variable.ConvertFromValues(vector, holder, "value", new Float64Array([ 1, 2, 3 ])), true);
  assert.deepEqual(vector.variable.ConvertToValues(vector, holder.value), [ 1, 2, 3 ]);
  assert.equal(Array.isArray(vector.variable.ConvertToValues(vector, holder.value)), true);

  const any = member("float32Array"), resized = { value: new Float32Array(2) };
  assert.equal(any.variable.AreEqual(any, resized.value, [ 1, 2, 3 ]), false);
  assert.equal(any.variable.ConvertFromValues(any, resized, "value", [ 1, 2, 3 ]), true);
  assert.equal(resized.value.length, 3);

  assert.equal(valid([ 1, 2 ], vector), false);
  assert.equal(valid([ 1, "2", 3 ], vector), false);
  assert.equal(valid(new DataView(new ArrayBuffer(12)), vector), false);
  assert.equal(valid([ 1, 2, 3, 4, 5 ], any), true);
});

test("an array member holding null gets owned storage of the right class", () =>
{
  assert.ok(write("vec3", [ 1, 2, 3 ]).value instanceof Float32Array);
  assert.ok(write("vec3d", [ 1, 2, 3 ]).value instanceof Float64Array);
  assert.ok(write("uint16Array", [ 1, 2 ]).value instanceof Uint16Array);
  assert.equal(write("uint16Array", [ 1, 2 ]).value.length, 2);
});

test("overlapping views copy without corrupting later elements", () =>
{
  const backing = new Float32Array([ 1, 2, 3, 4 ]);
  const entry = member("vec3"), holder = { value: backing.subarray(1, 4) };

  entry.variable.ConvertFromValues(entry, holder, "value", backing.subarray(0, 3));
  assert.deepEqual(Array.from(backing), [ 1, 1, 2, 3 ]);
});

test("clamped bytes clamp as native storage does, and integer arrays take integers and compare exactly", () =>
{
  assert.deepEqual(Array.from(write("uint8ClampedArray", [ 300, -5, 1, 2 ]).value), [ 255, 0, 1, 2 ]);
  assert.equal(write("uint8ClampedArray", [ 1.5 ]).ok, false, "an integer array takes integers (ConvertFromPython<INTARRAY>)");

  const entry = member("int32Array");
  assert.equal(entry.variable.AreEqual(entry, [ 1, 2 ], new Int32Array([ 1, 2 ])), true);
  assert.equal(entry.variable.AreEqual(entry, [ 1, 2 ], [ 1, 3 ]), false);
  assert.equal(valid([ 1, 1.5 ], entry), false);
});

test("float arrays keep Carbon's tolerant comparison and NaN quirk (CE-202), and Set still overwrites NaN", () =>
{
  const entry = member("vec3");

  assert.equal(entry.variable.AreEqual(entry, [ 0, 0, 0 ], [ 1e-7, 0, 0 ]), true);
  assert.equal(entry.variable.AreEqual(entry, [ NaN, 0, 0 ], [ 1, 0, 0 ]), true, "IsArrayEqual passes a NaN");
  const holder = { value: new Float32Array([ NaN, 0, 0 ]) };
  assert.equal(entry.variable.AreEqual(entry, holder.value, [ 1, 0, 0 ]), true, "so a comparison calls it unchanged");
  assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", [ 1, 0, 0 ]), true);
  assert.deepEqual(Array.from(holder.value), [ 1, 0, 0 ], "but the value is written");
  assert.equal(entry.variable.AreEqual(entry, [ -0 ], [ 0 ]), true);
});

test("double arrays keep double precision", () =>
{
  const entry = member("vec3d"), value = 0.1 + 0.2;
  assert.equal(write("vec3d", [ value, 0, 0 ]).value[0], value);
  assert.equal(entry.variable.AreEqual(entry, [ 1, 0, 0 ], [ 1 + 1e-13, 0, 0 ]), true);
  assert.equal(entry.variable.AreEqual(entry, [ 1, 0, 0 ], [ 1 + 1e-11, 0, 0 ]), false);
});

test("standard and shared strings keep everything; C and reference strings stop at the first NUL", () =>
{
  // A shared string is a std::string (BlueVariable.cpp:1020-1027); the deleted handler cut it at the NUL.
  for (const type of [ "string", "wstring", "sharedString", "sharedStringW" ]) assert.equal(write(type, "a\0b").value, "a\0b", type);

  for (const type of [ "cstring", "wcstring", "reference", "wreference" ])
  {
    const entry = member(type);
    assert.equal(write(type, "a\0b").value, "a", type);
    assert.equal(entry.variable.ConvertToValues(entry, "c\0d"), "c");
    assert.equal(entry.variable.AreEqual(entry, "a\0x", "a\0y"), true);
    assert.equal(valid(1, entry), false);
  }
});

test("a member with no type takes no value and reads as None, as Carbon's INVALID does", () =>
{
  const entry = VarEntry.create__TypedMember(Object, "value", { role: "member" }), holder = { value: 1 };

  assert.equal(entry.type, VARTYPE.INVALID);
  // ConvertFromPython<INVALID> returns false and ConvertToPython<INVALID> None (BlueVariable.cpp:137-146).
  assert.equal(valid(2, entry), false);
  assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", 2), false);
  assert.equal(entry.variable.ConvertToValues(entry, holder.value), null);
  assert.equal(holder.value, 1);
});

/** A class whose constructor sets what its field does not. */
class Defaulted
{
  static built = 0;
  name = "";
  weight = 0.5;
  position = new Float32Array([ 1, 2, 3 ]);
  items = [];
  child = null;
  embedded = null;
  held = null;

  constructor()
  {
    Defaulted.built++;
    this.name = "Listener";
  }
}

class Plain
{
  value = 1;
  Initialize() { Plain.initialized++; }
  static initialized = 0;
}

meta.decorateField(Plain, "value", type.float32);
meta.define({
  name: "DefaultPlain",
  interfaces: [ IInitialize ],
  members: [
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})(Plain);
meta.decorateField(Defaulted, "name", type.string);
meta.decorateField(Defaulted, "weight", type.float32);
meta.decorateField(Defaulted, "position", type.vec3);
meta.decorateField(Defaulted, "items", type.list("DefaultPlain"));
meta.decorateField(Defaulted, "child", type.object.ref("DefaultPlain"));
meta.decorateField(Defaulted, "embedded", type.object.embed("DefaultPlain"));
meta.define({
  name: "DefaultDefaulted",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "position", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "embedded", meta.READWRITE | meta.PERSIST ]
  ]
})(Defaulted);

test("copy and clone never lose a member to a default", () =>
{
  const source = new Defaulted(), target = new Defaulted();
  target.weight = 3;

  new Copier().CopyTo(source, target);
  assert.equal(target.weight, 0.5);
});

test("a path takes any text with no control characters, empty included, and keeps its accepts", () =>
{
  const path = VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: "path", accepts: [ "TriTextureRes" ] }, "value") });

  for (const value of [ "", "res:/dx9/model/a.black", "RES:/A/B.DDS", "res:/a\\b.dds", "dynamic:/name", "a b.dds", "c:/x/y.tga" ])
  {
    assert.equal(valid(value, path), true, value);
  }

  assert.equal(valid("res:/a\nb", path), false);
  assert.equal(valid("res:/a\0b", path), false);
  assert.equal(valid(1, path), false);
  assert.deepEqual(path.options.accepts, [ "TriTextureRes" ]);
  assert.equal(member("wpath").type, VARTYPE.STDWSTRING);
  assert.equal(valid("a\nb", member("expression")), true, "an expression is not a path");
});

test("a structure list load appends to a constructor's rows, as Carbon's DictReader does", () =>
{
  class Row { value = 0; }
  class Rows { rows = new BlueStructureList(Row); constructor() { this.rows.Append(Object.assign(new Row(), { value: 9 })); } }
  meta.decorateField(Row, "value", meta.struct.FLOAT32_1(0));
  meta.struct.define({ size: 4 })(Row);
  meta.define("DefaultRow")(Row);
  meta.decorateField(Rows, "rows", type.structList("DefaultRow"));
  meta.define({
    name: "DefaultRows",
    members: [
      [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ]
    ]
  })(Rows);

  const object = new Rows();
  object.rows[0].value = 0;
  const bag = blue.classes.graph.GetValues(object);

  // A record is written in full: every field of the list's structure definition, and its item class.
  assert.deepEqual(bag, { _type: "DefaultRows", rows: [ { _type: "DefaultRow", value: 0 } ] });
  // Quirk, reproduced (CE-240): DictReader.cpp:533-654 appends, so the constructor's row stays
  // first and a bag of such a class does not round-trip. No class in the runtime fills a structure list this way.
  assert.deepEqual(blue.classes.graph.ClassFrom(Rows, bag).rows.map(row => row.value), [ 9, 0 ]);
});

