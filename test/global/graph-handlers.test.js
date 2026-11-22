import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph, GRAPH_TYPES, VARTYPE, GraphMemberFlags } from "../../src/global/graph/index.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { memberFacts } from "../../src/global/blueexposure/type.js";
import { meta, type } from "../../src/blue/schema/index.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";

/** The row a typed field of a type makes, with its BlueVariable. */
const member = type => VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: type }, "value") });

/** Writes a value into a fresh holder through its row (CjsGraph.valueWrite). */
function write(type, value, stored = null)
{
  const entry = member(type), holder = { value: stored };
  CjsGraph.valueWrite(holder, "value", value, entry);
  return holder.value;
}

test("the table is data: every name has a storage kind, and the math names are lengths", () =>
{
  for (const [ name, entry ] of Object.entries(GRAPH_TYPES))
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

test("a script object and a callback are held by reference and equal only to themselves (AreEqual<PYOBJECT>, BlueVariable.cpp:601)", () =>
{
  // Be::PYOBJECTPTR is 11 and Be::SCRIPTCALLBACK 33 (blueexposure/include/BlueTypes.h:230,247).
  assert.equal(member("pyObject").type, VARTYPE.PYOBJECTPTR);
  assert.equal(member("scriptCallback").type, VARTYPE.SCRIPTCALLBACK);

  for (const kind of [ "pyObject", "scriptCallback" ])
  {
    const row = member(kind), holder = { value: null }, callback = () => 1;

    assert.equal(CjsGraph.valueSet(holder, "value", callback, row), true);
    assert.equal(CjsGraph.valueGet(holder, "value", row), callback);
    assert.equal(CjsGraph.valueSet(holder, "value", callback, row), false, "the same object again is no change");
    assert.equal(CjsGraph.valueIsEqual(callback, callback, row), true);
    assert.equal(CjsGraph.valueIsEqual(callback, () => 1, row), false);
    assert.equal(CjsGraph.valueIsUnchanged(callback, callback, row), true);
    assert.equal(CjsGraph.valueIsValid(null, row), true);
    CjsGraph.valueWrite(holder, "value", null, row);
    assert.equal(holder.value, null);
  }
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

test("an edge type is always a list of class names, the declared class first, and empty is dynamic", () =>
{
  const reference = (className, accepts) => VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: "rootRef", className, accepts }, "value") });

  assert.deepEqual(member("rootRef").edgeType, []);
  assert.deepEqual(reference("First").edgeType, [ "First" ]);
  assert.deepEqual(reference("First", [ "First", "Second" ]).edgeType, [ "First", "Second" ]);
  assert.equal(member("float32").edgeType.length, 0);
});

test("a member holds what any listed class accepts, and anything else is refused", () =>
{
  class Effect { name = ""; }
  class Material { name = ""; }
  class Other { name = ""; }
  class Area { effect = null; }

  for (const [ ctor, name ] of [ [ Effect, "ListedEffect" ], [ Material, "ListedMaterial" ], [ Other, "ListedOther" ] ])
  {
    meta.decorateField(ctor, "name", type.string);
    meta.define({
      name: name,
      members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ]
      ]
    })(ctor);
  }
  meta.decorateField(Area, "effect", type.object.ref([ Effect, Material ]));
  meta.define({
    name: "ListedArea",
    members: [
      [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ]
    ]
  })(Area);

  const area = new Area();
  area.effect = new Material();
  assert.equal(CjsGraph.get(area, { allowedOrigins: ClassInfo.typedOrigins, full: true, typeTags: true }).effect._type, "ListedMaterial");

  area.effect = new Other();
  assert.throws(() => CjsGraph.get(area, { allowedOrigins: ClassInfo.typedOrigins, full: true }), /not assignable to ListedEffect: holds ListedOther/);
});

test("a member that names a class nothing defines is refused by every read and walk, whatever it holds", () =>
{
  class Second { name = ""; }
  class Stranger { name = ""; }
  class Holder { either = null; }
  meta.decorateField(Second, "name", type.string);
  meta.define({
    name: "UndefinedFirstSecond",
    members: [
      [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ]
    ]
  })(Second);
  meta.decorateField(Holder, "either", type.object.ref([ "UndefinedFirstMissing", "UndefinedFirstSecond" ]));
  meta.define({
    name: "UndefinedFirstHolder",
    members: [
      [ meta.ATTR, "either", meta.READWRITE | meta.PERSIST ]
    ]
  })(Holder);

  // An object of the second, defined class: the first name is still asked, and it is a mistake.
  const holder = new Holder();
  holder.either = new Second();
  assert.throws(() => CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true }), /Unknown graph class: UndefinedFirstMissing/);
  assert.throws(() => CjsGraph.traverse(holder, () => {}), /Unknown graph class: UndefinedFirstMissing/);

  // An object of a class the graph has no definition for stops the whole walk.
  holder.either = new Stranger();
  assert.throws(() => CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true }), /Unknown graph class/);
  assert.throws(() => CjsGraph.traverse(holder, () => {}), /Unknown graph class/);

  class Missing extends Second {}
  meta.define({ name: "UndefinedFirstMissing", chainTo: Second })(Missing);
  holder.either = new Second();
  assert.deepEqual(CjsGraph.get(holder, { allowedOrigins: ClassInfo.typedOrigins, full: true, typeTags: true }).either, { _type: "UndefinedFirstSecond", name: "" });
});

test("a name's rows are listed derived first", () =>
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
  // A runtime-only member claims its name and is never read.
  meta.decorateField(Derived, "skipped", type.resource());
  meta.define({
    name: "PersistDerived",
    chainTo: Base,
    members: [
      [ meta.ATTR, "shared", meta.READWRITE | meta.PERSIST, "derived" ],
      [ meta.ATTR, "skipped", meta.NONE ]
    ]
  })(Derived);

  const info = CjsGraph.getClassInfo(Derived), { compiled } = info;
  assert.deepEqual(compiled.members.filter(member => member.name === "shared").map(member => member.key), [ "derived", "base" ]);
  assert.equal(CjsGraph._FindEntry(info, "quiet").flags, EDITFLAGS.READWRITE);
  assert.equal(CjsGraph._FindEntry(info, "skipped").flags, GraphMemberFlags.RUNTIMEONLY);
  assert.deepEqual(Object.keys(compiled).sort(), [ "bases", "chain", "defaults", "interfaces", "members", "ownMembers", "tables", "teardown" ], "the rows, their exposure chain, the cast closures, the teardown and what is built from them when asked");
});

test("floating-point members take NaN and Infinity as numbers or as values' strings, and no other string", () =>
{
  for (const type of [ "float32", "float64" ])
  {
    const entry = member(type);
    assert.equal(CjsGraph.valueIsValid(1.5, entry), true);
    for (const good of [ NaN, Infinity, -Infinity, "NaN", "Infinity", "-Infinity" ]) assert.equal(CjsGraph.valueIsValid(good, entry), true, `${type} ${good}`);
    for (const bad of [ "nan", "inf", "1", "+Infinity", "" ]) assert.equal(CjsGraph.valueIsValid(bad, entry), false, `${type} ${bad}`);
  }

  for (const type of [ "vec3", "vec3d" ])
  {
    const entry = member(type);
    assert.equal(CjsGraph.valueIsValid([ 1, "NaN", 3 ], entry), true);
    assert.equal(CjsGraph.valueIsValid(new Float32Array([ 1, NaN, 3 ]), entry), true);
    assert.equal(CjsGraph.valueIsValid([ 1, "nan", 3 ], entry), false, `${type} refuses any other string`);
  }

  assert.equal(CjsGraph.valueIsValid("NaN", member("int32")), false, "an integer member takes no string");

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
  CjsGraph.set(set, { weight: "NaN", position: [ 0, "Infinity", 0 ] }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.ok(Number.isNaN(set.weight));
  assert.equal(set.position[1], Infinity);
  assert.equal(CjsGraph.from(Holder, { weight: "-Infinity" }, { allowedOrigins: ClassInfo.typedOrigins }).weight, -Infinity);
  assert.throws(() => CjsGraph.set(new Holder(), { weight: "nan" }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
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
    for (const incoming of [ NaN, "NaN", Infinity, "-Infinity" ])
    {
      const object = new Live();
      // Always written; whether it is reported changed is AreEqual's, whose CE-202 quirk passes a NaN element.
      CjsGraph.set(object, { [key]: [ 0, incoming, 0 ] }, { allowedOrigins: ClassInfo.typedOrigins });
      assert.equal(Object.is(object[key][1], Number(incoming)), true, `${key} holds ${incoming}`);

      CjsGraph.set(object, { [key]: [ 0, 0, 0 ] }, { allowedOrigins: ClassInfo.typedOrigins });
      assert.equal(object[key][1], 0, `${key} 0 over ${incoming}`);
    }
  }

  // The same through a map of vec3: each item is written whatever AreEqual says.
  class LiveMap { m = new Map([ [ "x", new Float32Array(3) ] ]); }
  meta.decorateField(LiveMap, "m", type.map("vec3"));
  meta.define({
    name: "NonFiniteLiveMap",
    members: [
      [ meta.ATTR, "m", meta.READWRITE | meta.PERSIST ]
    ]
  })(LiveMap);
  for (const incoming of [ NaN, "NaN", Infinity ])
  {
    const object = new LiveMap();
    CjsGraph.set(object, { m: { x: [ 0, incoming, 0 ] } }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.equal(Object.is(object.m.get("x")[1], Number(incoming)), true, `map item takes ${incoming}`);
    CjsGraph.set(object, { m: { x: [ 0, 0, 0 ] } }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.equal(object.m.get("x")[1], 0, `map item takes 0 over ${incoming}`);
  }
});

test("get writes a non-finite number as the string values carry it, and from reads it back", () =>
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

  assert.deepEqual(CjsGraph.get(new Stored(), { allowedOrigins: ClassInfo.typedOrigins, full: true }), { weight: 1, twice: 2, position: [ 0, 0, 0 ], wide: [ 0, 0, 0 ] });

  const object = Object.assign(new Stored(), { weight: NaN, twice: Infinity });
  object.position[1] = NaN;
  object.wide[2] = -Infinity;
  const values = CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins, full: true });
  assert.deepEqual(values, { weight: "NaN", twice: "Infinity", position: [ 0, "NaN", 0 ], wide: [ 0, 0, "-Infinity" ] });
  assert.deepEqual(JSON.parse(JSON.stringify(values)), values, "survives JSON");

  const back = CjsGraph.from(Stored, values, { allowedOrigins: ClassInfo.typedOrigins });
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
      if (refused(type, value)) assert.throws(() => write(type, value), /Invalid value for graph member/, `${type} ${value}`);
      else assert.equal(write(type, value), new ctor([ value ])[0], `${type} ${value}`);
    }

    const entry = member(type), limit = new ctor([ -1 ])[0];
    assert.equal(CjsGraph.valueIsValid(limit, entry), true);
    assert.equal(CjsGraph.valueIsValid(1.5, entry), false);
    assert.equal(CjsGraph.valueIsValid("1", entry), false);
  }

  assert.equal(CjsGraph.valueIsValid(256, member("uint8")), true, "BYTE casts any int");
  assert.equal(CjsGraph.valueIsValid(2 ** 31, member("int32")), false, "LONG checks its range");
});

test("64-bit members keep BigInt precision, take safe integers and raw word pairs, and refuse one out of range", () =>
{
  const signed = member("int64"), unsigned = member("uint64");

  // An int out of the type's range is refused, as PyLong_AsLongLong overflows (BlueVariable.cpp:510-527, 550-568); the deleted
  // handler wrapped it.
  assert.throws(() => write("int64", 2n ** 63n), /Invalid value for graph member/);
  assert.throws(() => write("uint64", -1n), /Invalid value for graph member/);
  assert.equal(write("int64", 42), 42, "a safe integer stays as given, so reader-built objects agree");
  assert.equal(write("uint64", [ 1, 2 ]), (1n << 32n) | 2n);
  assert.equal(write("uint64", [ -1, -1 ]), 2n ** 64n - 1n);

  assert.equal(CjsGraph.valueIsValid(2n ** 63n - 1n, signed), true);
  assert.equal(CjsGraph.valueIsValid(2n ** 63n, signed), false);
  assert.equal(CjsGraph.valueIsValid(-1n, unsigned), false);
  assert.equal(CjsGraph.valueIsValid(-1, unsigned), false);
  assert.equal(CjsGraph.valueIsValid("123", signed), true);
  assert.equal(CjsGraph.valueIsValid("1.5", signed), false);
  assert.equal(CjsGraph.valueIsValid([ 1, 2 ], signed), true);
  assert.equal(CjsGraph.valueIsValid([ 1 ], signed), false);
  assert.equal(CjsGraph.valueIsEqual(5, 5n, signed), true);
  assert.equal(CjsGraph.valueIsUnchanged(null, 5, signed), false);
});

test("float Set always writes, as Carbon's setattr does, and reports a change by AreEqual", () =>
{
  let stored = Math.fround(0.1), writes = 0;
  const target = { get value() { return stored; }, set value(v) { stored = v; writes++; } };
  const entry = member("float32");

  assert.equal(CjsGraph.valueSet(target, "value", 0.1, entry), false);
  assert.equal(writes, 1);
  assert.equal(CjsGraph.valueSet(target, "value", 0.2, entry), true);
  assert.equal(stored, Math.fround(0.2));
  assert.equal(writes, 2);
});

test("AreEqual has Carbon's tolerance, and a stored null is always overwritten", () =>
{
  const float = member("float32"), double = member("float64");

  assert.equal(CjsGraph.valueIsEqual(0, Math.fround(1e-7), float), true);
  assert.equal(CjsGraph.valueIsEqual(0, 1e-13, double), true);
  assert.equal(CjsGraph.valueIsEqual(0, 1e-11, double), false);
  assert.equal(CjsGraph.valueIsEqual(-0, 0, float), true);
  assert.equal(CjsGraph.valueIsEqual(NaN, NaN, float), false, "NaN never equals itself within a tolerance");
  assert.equal(CjsGraph.valueIsUnchanged(null, 0, float), false);
  assert.equal(CjsGraph.valueIsUnchanged(null, "", member("string")), false);
});

test("arrays take plain and typed input, keep fixed storage and resize only a variable length", () =>
{
  const vector = member("vec3"), holder = { value: new Float32Array(3) }, { value: stored } = holder;

  assert.equal(CjsGraph.valueSet(holder, "value", [ 1, 2, 3 ], vector), true);
  assert.equal(holder.value, stored, "fixed storage keeps its identity");
  assert.equal(CjsGraph.valueSet(holder, "value", new Float64Array([ 1, 2, 3 ]), vector), false);
  assert.deepEqual(CjsGraph.valueGet(holder, "value", vector), [ 1, 2, 3 ]);
  assert.equal(Array.isArray(CjsGraph.valueGet(holder, "value", vector)), true);

  const any = member("float32Array"), resized = { value: new Float32Array(2) };
  assert.equal(CjsGraph.valueSet(resized, "value", [ 1, 2, 3 ], any), true);
  assert.equal(resized.value.length, 3);

  assert.equal(CjsGraph.valueIsValid([ 1, 2 ], vector), false);
  assert.equal(CjsGraph.valueIsValid([ 1, "2", 3 ], vector), false);
  assert.equal(CjsGraph.valueIsValid(new DataView(new ArrayBuffer(12)), vector), false);
  assert.equal(CjsGraph.valueIsValid([ 1, 2, 3, 4, 5 ], any), true);
});

test("an array member holding null gets owned storage of the right class", () =>
{
  assert.ok(write("vec3", [ 1, 2, 3 ]) instanceof Float32Array);
  assert.ok(write("vec3d", [ 1, 2, 3 ]) instanceof Float64Array);
  assert.ok(write("uint16Array", [ 1, 2 ]) instanceof Uint16Array);
  assert.equal(write("uint16Array", [ 1, 2 ]).length, 2);
});

test("overlapping views copy without corrupting later elements", () =>
{
  const backing = new Float32Array([ 1, 2, 3, 4 ]);
  const entry = member("vec3"), holder = { value: backing.subarray(1, 4) };

  CjsGraph.valueWrite(holder, "value", backing.subarray(0, 3), entry);
  assert.deepEqual(Array.from(backing), [ 1, 1, 2, 3 ]);
});

test("clamped bytes clamp as native storage does, and integer arrays take integers and compare exactly", () =>
{
  assert.deepEqual(Array.from(write("uint8ClampedArray", [ 300, -5, 1, 2 ])), [ 255, 0, 1, 2 ]);
  assert.throws(() => write("uint8ClampedArray", [ 1.5 ]), /Invalid value for graph member/, "an integer array takes integers (ConvertFromPython<INTARRAY>)");

  const entry = member("int32Array");
  assert.equal(CjsGraph.valueIsEqual([ 1, 2 ], new Int32Array([ 1, 2 ]), entry), true);
  assert.equal(CjsGraph.valueIsEqual([ 1, 2 ], [ 1, 3 ], entry), false);
  assert.equal(CjsGraph.valueIsValid([ 1, 1.5 ], entry), false);
});

test("float arrays keep Carbon's tolerant comparison and NaN quirk (CE-202), and Set still overwrites NaN", () =>
{
  const entry = member("vec3");

  assert.equal(CjsGraph.valueIsEqual([ 0, 0, 0 ], [ 1e-7, 0, 0 ], entry), true);
  assert.equal(CjsGraph.valueIsEqual([ NaN, 0, 0 ], [ 1, 0, 0 ], entry), true, "IsArrayEqual passes a NaN");
  assert.equal(CjsGraph.valueIsUnchanged(new Float32Array([ NaN, 0, 0 ]), [ 1, 0, 0 ], entry), true, "so the report calls it unchanged");
  const holder = { value: new Float32Array([ NaN, 0, 0 ]) };
  assert.equal(CjsGraph.valueSet(holder, "value", [ 1, 0, 0 ], entry), false);
  assert.deepEqual(Array.from(holder.value), [ 1, 0, 0 ], "but the value is written");
  assert.equal(CjsGraph.valueIsEqual([ -0 ], [ 0 ], entry), true);
});

test("double arrays keep double precision", () =>
{
  const entry = member("vec3d"), value = 0.1 + 0.2;
  assert.equal(write("vec3d", [ value, 0, 0 ])[0], value);
  assert.equal(CjsGraph.valueIsEqual([ 1, 0, 0 ], [ 1 + 1e-13, 0, 0 ], entry), true);
  assert.equal(CjsGraph.valueIsEqual([ 1, 0, 0 ], [ 1 + 1e-11, 0, 0 ], entry), false);
});

test("standard and shared strings keep everything; C and reference strings stop at the first NUL", () =>
{
  // A shared string is a std::string (BlueVariable.cpp:1020-1027); the deleted handler cut it at the NUL.
  for (const type of [ "string", "wstring", "sharedString", "sharedStringW" ]) assert.equal(write(type, "a\0b"), "a\0b", type);

  for (const type of [ "cstring", "wcstring", "reference", "wreference" ])
  {
    const entry = member(type);
    assert.equal(write(type, "a\0b"), "a", type);
    assert.equal(CjsGraph.valueGet({ value: "c\0d" }, "value", entry), "c");
    assert.equal(CjsGraph.valueIsEqual("a\0x", "a\0y", entry), true);
    assert.equal(CjsGraph.valueIsValid(1, entry), false);
  }
});

test("a member with no type takes no value and reads as None, as Carbon's INVALID does", () =>
{
  const entry = VarEntry.create__TypedMember(Object, "value", { role: "member" }), holder = { value: 1 };

  assert.equal(entry.type, VARTYPE.INVALID);
  // ConvertFromPython<INVALID> returns false and ConvertToPython<INVALID> None (BlueVariable.cpp:137-146).
  assert.equal(CjsGraph.valueIsValid(2, entry), false);
  assert.throws(() => CjsGraph.valueWrite(holder, "value", 2, entry), /Invalid value for graph member/);
  assert.throws(() => CjsGraph.valueSet(holder, "value", 2, entry), /Invalid value for graph member/);
  assert.equal(CjsGraph.valueGet(holder, "value", entry), null);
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

test("get leaves out what a new instance holds, and full keeps it", () =>
{
  const object = new Defaulted();

  assert.deepEqual(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins }), {});
  assert.deepEqual(Object.keys(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins, full: true })), [ "name", "weight", "position", "items", "child", "embedded" ]);

  object.weight = 2;
  assert.deepEqual(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins }), { weight: 2 });
});

test("a default is what the constructor left, so an empty name is written, and reads back", () =>
{
  const object = new Defaulted();
  object.name = "";

  const bag = CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins });
  assert.deepEqual(bag, { name: "" });
  assert.equal(CjsGraph.from(Defaulted, bag, { allowedOrigins: ClassInfo.typedOrigins }).name, "");
});

test("comparison keeps Carbon's tolerance", () =>
{
  const object = new Defaulted();
  object.weight = 0.5 + 1e-7;
  object.position[1] = 2 + 1e-7;

  assert.deepEqual(CjsGraph.get(object), {});
});

test("a held object is written, an empty list is not, and a list with items is", () =>
{
  const object = new Defaulted();
  object.child = new Plain();
  object.items.push(new Plain());

  assert.deepEqual(Object.keys(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins })), [ "items", "child" ]);
});

test("an embedded object at its defaults is left out, and one that differs is written", () =>
{
  class Holder { embedded = new Plain(); }
  meta.decorateField(Holder, "embedded", type.object.embed("DefaultPlain"));
  meta.define({
    name: "DefaultHolder",
    members: [
      [ meta.ATTR, "embedded", meta.READWRITE | meta.PERSIST ]
    ]
  })(Holder);

  const object = new Holder();
  assert.deepEqual(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins }), {});

  object.embedded.value = 7;
  assert.deepEqual(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins }), { embedded: { value: 7 } });
});

test("defaults come from the first object a door creates, or one spare with no Initialize, once", () =>
{
  class Fresh { value = 1; constructor() { Fresh.built++; } static built = 0; Initialize() { Fresh.initialized++; } static initialized = 0; }
  meta.decorateField(Fresh, "value", type.float32);
  meta.define({
    name: "DefaultFresh",
    interfaces: [ IInitialize ],
    members: [
      [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
    ]
  })(Fresh);

  const first = new Fresh();
  assert.equal(Fresh.built, 1);
  assert.deepEqual(CjsGraph.get(first, { allowedOrigins: ClassInfo.typedOrigins }), {});
  assert.equal(Fresh.built, 2, "no capture yet, so one spare");
  assert.equal(Fresh.initialized, 0);
  assert.deepEqual(CjsGraph.get(new Fresh(), { allowedOrigins: ClassInfo.typedOrigins }), {});
  assert.equal(Fresh.built, 3, "the spare is only built once");

  class Door { value = 1; constructor() { Door.built++; } static built = 0; }
  meta.decorateField(Door, "value", type.float32);
  meta.define({
    name: "DefaultDoor",
    members: [
      [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
    ]
  })(Door);

  const created = CjsGraph.from(Door, { value: 9 }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(Door.built, 1);
  assert.deepEqual(CjsGraph.get(created, { allowedOrigins: ClassInfo.typedOrigins }), { value: 9 });
  assert.equal(Door.built, 1, "the door's own instance was captured before its values");
});

test("copy and clone never lose a member to a default", () =>
{
  const source = new Defaulted(), target = new Defaulted();
  target.weight = 3;

  CjsGraph.copy(source, target, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(target.weight, 0.5);
});

test("a path takes any text with no control characters, empty included, and keeps its accepts", () =>
{
  const path = VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: "path", accepts: [ "TriTextureRes" ] }, "value") });

  for (const value of [ "", "res:/dx9/model/a.black", "RES:/A/B.DDS", "res:/a\\b.dds", "dynamic:/name", "a b.dds", "c:/x/y.tga" ])
  {
    assert.equal(CjsGraph.valueIsValid(value, path), true, value);
  }

  assert.equal(CjsGraph.valueIsValid("res:/a\nb", path), false);
  assert.equal(CjsGraph.valueIsValid("res:/a\0b", path), false);
  assert.equal(CjsGraph.valueIsValid(1, path), false);
  assert.deepEqual(path.options.accepts, [ "TriTextureRes" ]);
  assert.equal(member("wpath").type, VARTYPE.STDWSTRING);
  assert.equal(CjsGraph.valueIsValid("a\nb", member("expression")), true, "an expression is not a path");
});

test("a held object a constructor built is written against what the constructor put there", () =>
{
  class Curve { scale = 1; offset = 0; }
  class Owner { curve = new Curve(); constructor() { this.curve.scale = 5; } }
  meta.decorateField(Curve, "scale", type.float32);
  meta.decorateField(Curve, "offset", type.float32);
  meta.define({
    name: "DefaultCurve",
    members: [
      [ meta.ATTR, "scale", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "offset", meta.READWRITE | meta.PERSIST ]
    ]
  })(Curve);
  meta.decorateField(Owner, "curve", type.object.ref("DefaultCurve"));
  meta.define({
    name: "DefaultOwner",
    members: [
      [ meta.ATTR, "curve", meta.READWRITE | meta.PERSIST ]
    ]
  })(Owner);

  const object = new Owner();
  object.curve.scale = 1;
  const bag = CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins });

  assert.deepEqual(bag, { curve: { scale: 1 } }, "1 is the class's default, not this member's");
  assert.equal(CjsGraph.from(Owner, bag, { allowedOrigins: ClassInfo.typedOrigins }).curve.scale, 1);
});

test("a structure list load appends to a constructor's rows, as Carbon's DictReader does", () =>
{
  class Row { value = 0; }
  class Rows { rows = [ Object.assign(new Row(), { value: 9 }) ]; }
  meta.decorateField(Row, "value", type.float32);
  meta.define({
    name: "DefaultRow",
    members: [
      [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
    ]
  })(Row);
  meta.decorateField(Rows, "rows", type.structList("DefaultRow"));
  meta.define({
    name: "DefaultRows",
    members: [
      [ meta.ATTR, "rows", meta.READWRITE | meta.PERSIST ]
    ]
  })(Rows);

  const object = new Rows();
  object.rows[0].value = 0;
  const bag = CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins });

  assert.deepEqual(bag, { rows: [ {} ] });
  // Quirk, reproduced (CE-240, cppctamber 2026-11-16): DictReader.cpp:533-654 appends, so the constructor's row stays
  // first and a bag of such a class does not round-trip. No class in the runtime fills a structure list this way.
  assert.deepEqual(CjsGraph.from(Rows, bag, { allowedOrigins: ClassInfo.typedOrigins }).rows.map(row => row.value), [ 9, 0 ]);
});

test("a Map of plain values reads, writes and compares through its item, nested vectors included", () =>
{
  class Maps { weights = new Map(); curves = new Map(); }
  meta.decorateField(Maps, "weights", type.map("float64"));
  meta.decorateField(Maps, "curves", type.map({ kind: "array", itemType: "float64" }));
  meta.define({
    name: "ValuesMaps",
    members: [
      [ meta.ATTR, "weights", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "curves", meta.READWRITE | meta.PERSIST ]
    ]
  })(Maps);

  const object = new Maps(), { weights } = object;
  object.weights.set("a", 1);
  object.curves.set("b", [ 1, 2 ]);

  assert.deepEqual(CjsGraph.get(object, { allowedOrigins: ClassInfo.typedOrigins }), { weights: { a: 1 }, curves: { b: [ 1, 2 ] } });
  assert.equal(CjsGraph.set(object, { weights: { a: 1 }, curves: { b: [ 1, 2 ] } }, { allowedOrigins: ClassInfo.typedOrigins }), false);

  CjsGraph.set(object, { weights: { a: 2, c: 3 } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(object.weights, weights, "the Map keeps its identity");
  assert.deepEqual(Array.from(object.weights), [ [ "a", 2 ], [ "c", 3 ] ]);

  const built = CjsGraph.from(Maps, { weights: { x: 1 } }, { allowedOrigins: ClassInfo.typedOrigins });
  assert.equal(built.weights.get("x"), 1);
  assert.throws(() => CjsGraph.set(object, { weights: { a: "no" } }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/);
  assert.throws(() => CjsGraph.set(object, { weights: { a: "nan" } }, { allowedOrigins: ClassInfo.typedOrigins }), /Invalid value/, "only values' own strings for a non-finite item");
});

test("metadata travels with a get and a set through the store it is given, and copy leaves it", () =>
{
  const table = new WeakMap();
  const store = {
    GetMetadata: object => table.get(object) ?? null,
    Set(object, key, value) { const row = table.get(object) ?? {}; row[key] = value; table.set(object, row); }
  };
  class Tagged { value = 1; }
  meta.decorateField(Tagged, "value", type.float32);
  meta.define({
    name: "MetadataTagged",
    members: [
      [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
    ]
  })(Tagged);

  CjsGraph.setMetadataStore(store);
  try
  {
    const object = new Tagged();
    store.Set(object, "sof_source_id", "7");

    const bag = CjsGraph.get(object);
    assert.deepEqual(bag, { __bluemetadata__: { sof_source_id: "7" } });

    const built = CjsGraph.from(Tagged, bag);
    assert.deepEqual(store.GetMetadata(built), { sof_source_id: "7" });
    assert.equal(CjsGraph.set(built, bag), false, "metadata is not a member, so it is no change");

    const target = new Tagged();
    CjsGraph.copy(object, target);
    assert.equal(store.GetMetadata(target), null, "Copier copies members only");
  }
  finally { CjsGraph.setMetadataStore(null); }
});

test("diff says what set would change and writes nothing", () =>
{
  class Part { value = 1; label = ""; }
  class Whole { part = new Part(); name = ""; items = []; }
  meta.decorateField(Part, "value", type.float32);
  meta.decorateField(Part, "label", type.string);
  meta.define({
    name: "DiffPart",
    members: [
      [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "label", meta.READWRITE | meta.PERSIST ]
    ]
  })(Part);
  meta.decorateField(Whole, "part", type.object.ref("DiffPart"));
  meta.decorateField(Whole, "name", type.string);
  meta.decorateField(Whole, "items", type.list("DiffPart"));
  meta.define({
    name: "DiffWhole",
    members: [
      [ meta.ATTR, "part", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ]
    ]
  })(Whole);

  const object = new Whole();
  assert.equal(CjsGraph.diff(object, { name: "", part: { value: 1 } }, { allowedOrigins: ClassInfo.typedOrigins }), false);
  assert.equal(CjsGraph.diff(object, { part: { value: 1 + 1e-7 } }, { allowedOrigins: ClassInfo.typedOrigins }), false, "inside the tolerance");

  const values = { name: "a", part: { value: 2, label: "" }, items: [ { value: 3 } ] };
  assert.deepEqual(CjsGraph.diff(object, values, { allowedOrigins: ClassInfo.typedOrigins }), { name: "a", part: { value: 2 }, items: [ { value: 3 } ] });
  assert.equal(object.name, "");
  assert.equal(object.part.value, 1);
  assert.equal(object.items.length, 0);
  assert.throws(() => CjsGraph.diff(object, { nothing: 1 }, { allowedOrigins: ClassInfo.typedOrigins }), /Unknown graph member/);
});
