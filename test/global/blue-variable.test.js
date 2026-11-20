import assert from "node:assert/strict";
import { test } from "node:test";
import { BlueVariable } from "../../src/global/blueexposure/BlueVariable.js";
import { CjsGraph, VARTYPE } from "../../src/global/graph/index.js";

// Graph plan step 5e, commit A2: every leaf type's handler and its BlueVariable, side by side on the same rows and
// inputs. Where they differ, the difference is Carbon's (BlueVariable.cpp, BlueExtractArgument.cpp) and is listed
// below; A3 moves the call sites to the variable and takes exactly these differences.

/** A compiled row of a type name. */
const row = type => CjsGraph.compileMember({ name: "value", type });

const LEAF_TYPES = [
  "float32", "float64", "boolean", "int8", "uint8", "int16", "uint16", "int32", "uint32", "int64", "uint64",
  "string", "wstring", "path", "wpath", "expression", "cstring", "wcstring", "reference", "wreference",
  "sharedString", "sharedStringW", "pyObject", "scriptCallback", "vec2", "vec3", "vec4", "quat", "color", "mat3", "mat4",
  "float32Array", "vec2d", "vec3d", "vec4d", "float64Array", "vec3i", "int8Array", "uint8Array", "uint8ClampedArray",
  "int16Array", "uint16Array", "int32Array", "uint32Array"
];

const callback = () => 1;
const INPUTS = [
  0, 1, -1, 1.5, 255, 256, -129, 70000, 2 ** 31, -(2 ** 31) - 1, 2 ** 32, 2 ** 53, true, false, "NaN", "Infinity", "text",
  "a\0b", "1:\u0001", "12345678901234567890", 12345678901234567890n, [ 1, 2 ], [ 1, 2, 3 ], [ 1, 2, 3, 4 ],
  [ 1, "NaN", 3 ], [ 1.5, 2, 3 ], new Float32Array([ 1, 2, 3, 4 ]), Array.from({ length: 9 }, (_, i) => i),
  Array.from({ length: 16 }, (_, i) => i), null, callback, {}
];

/** What a value reads as in a report: typed arrays and bigints by text. */
const show = value => typeof value === "bigint" ? `${value}n` : ArrayBuffer.isView(value) ? `${value.constructor.name}[${Array.from(value)}]` : typeof value === "function" ? "fn" : JSON.stringify(value);

/** Each input through the handler (IsValidValue, then Write) and through the variable (ConvertFromValues). */
function readBoth(type)
{
  const differences = [];
  for (const input of INPUTS)
  {
    const entry = row(type);
    let handlerOk, handlerStored, variableOk, variableStored;
    try
    {
      handlerOk = entry.handler.IsValidValue(input, entry);
      const holder = { value: null };
      if (handlerOk) entry.handler.Write(holder, "value", input, entry);
      handlerStored = holder.value;
    }
    catch { handlerOk = "threw"; }
    try
    {
      const holder = { value: null };
      variableOk = entry.variable.ConvertFromValues(entry, holder, "value", input);
      variableStored = holder.value;
    }
    catch { variableOk = "threw"; }
    const a = handlerOk === true ? show(handlerStored) : `refused`;
    const b = variableOk === true ? show(variableStored) : `refused`;
    if (a !== b) differences.push(`${type} ${show(input)}: handler ${a}, variable ${b}`);
  }
  return differences;
}

test("a row holds its type's variable from the compile (VarEntry.variable)", () =>
{
  for (const type of LEAF_TYPES)
  {
    const entry = row(type);
    assert.ok(entry.variable === BlueVariable.getBlueVariableFromVarType(entry.type), type);
  }
});

test("every Carbon VARTYPE and ours has a variable with the four functions (BlueVariable.cpp:1104-1137)", () =>
{
  for (const [ name, type ] of Object.entries(VARTYPE))
  {
    if (name === "VARTYPE_MAX" || name === "VARTYPE_FORCELONG") continue;
    const variable = BlueVariable.getBlueVariableFromVarType(type);
    assert.ok(variable instanceof BlueVariable, name);
    for (const method of [ "AreEqual", "ConvertFromValues", "ConvertToValues", "Copy" ]) assert.equal(typeof variable[method], "function", `${name}.${method}`);
  }
  assert.ok(BlueVariable.getBlueVariableFromVarType(VARTYPE.FLOAT) === BlueVariable.getBlueVariableFromVarType(VARTYPE.FLOAT), "one per type");
});

test("reading: handler and variable agree on every input but Carbon's listed differences", () =>
{
  const differences = LEAF_TYPES.flatMap(readBoth);
  assert.deepEqual(differences, EXPECTED_READ_DIFFERENCES);
});

test("equality: handler IsEqual and variable AreEqual agree but on Carbon's listed differences", () =>
{
  const numbers = [ [ 1, 1 ], [ 1, 1 + 1e-7 ], [ 1, 1 + 1e-13 ], [ 1, 1.001 ], [ 0, -0 ], [ NaN, NaN ], [ 5, 6 ] ];
  const pairs = {
    number: numbers,
    integer: [ [ 1, 1 ], [ 5, 6 ], [ 0, -0 ] ],
    bigint: [ [ 5, 5n ], [ 2n ** 63n, 2n ** 63n ], [ 5, 6 ] ],
    boolean: [ [ true, true ], [ true, false ] ],
    string: [ [ "a", "a" ], [ "a", "b" ], [ null, null ], [ null, "a" ] ],
    array: [ [ [ 1, 2, 3 ], [ 1, 2, 3 ] ], [ [ 1, 2, 3 ], [ 1, 2, 4 ] ], [ [ 1, NaN, 3 ], [ 1, 2, 3 ] ], [ [ 1, 2 ], [ 1, 2, 3 ] ] ],
    object: [ [ callback, callback ], [ callback, () => 2 ] ]
  };
  const form = type => /Array$|^vec|^mat|^quat$|^color$/u.test(type) ? "array" : /64$/u.test(type) && /int/u.test(type) ? "bigint"
    : type === "boolean" ? "boolean" : /string|String|path|expression|reference/u.test(type) ? "string"
      : type === "pyObject" || type === "scriptCallback" ? "object" : /int/u.test(type) ? "integer" : "number";
  const differences = [];
  for (const type of LEAF_TYPES)
  {
    const entry = row(type);
    for (const [ a, b ] of pairs[form(type)])
    {
      if (Array.isArray(a) && entry.length !== 0 && (a.length !== entry.length || b.length !== entry.length)) continue;
      let x, y;
      try { x = entry.handler.IsEqual(a, b, entry); } catch { x = "threw"; }
      try { y = entry.variable.AreEqual(entry, a, b); } catch { y = "threw"; }
      if (x !== y) differences.push(`${type} ${show(a)} ${show(b)}: handler ${x}, variable ${y}`);
    }
  }
  assert.deepEqual(differences, EXPECTED_EQUAL_DIFFERENCES);
});

test("writing: handler Get and variable ConvertToValues agree on stored values", () =>
{
  const stored = { float32: [ 1.5, NaN, Infinity ], float64: [ 0.1, -Infinity ], boolean: [ true ], int32: [ -5 ], uint64: [ 2n ** 63n, 5 ],
    string: [ "x" ], cstring: [ "x" ], vec3: [ new Float32Array([ 1, NaN, 3 ]) ], vec3d: [ new Float64Array([ 1, 2, 3 ]) ],
    vec3i: [ new Int32Array([ 1, 2, 3 ]) ], pyObject: [ callback ] };
  for (const [ type, values ] of Object.entries(stored))
  {
    const entry = row(type);
    for (const value of values)
      assert.deepEqual(entry.variable.ConvertToValues(entry, value), entry.handler.Get({ value }, "value", entry), `${type} ${show(value)}`);
  }
});

test("copy: value types assign, arrays copy their storage, a weak reference shares its target (BlueVariable.cpp:869-875)", () =>
{
  const float = row("float32");
  const dst = { value: 0 }, src = { value: 2.5 };
  assert.equal(float.variable.Copy(float, dst, src, "value", null), true);
  assert.equal(dst.value, 2.5);

  const vector = row("vec3"), to = { value: new Float32Array(3) }, from = { value: new Float32Array([ 1, 2, 3 ]) };
  const storage = to.value;
  assert.equal(vector.variable.Copy(vector, to, from, "value", null), true);
  assert.ok(to.value === storage, "a fixed member is written in place");
  assert.deepEqual(Array.from(to.value), [ 1, 2, 3 ]);

  const weak = row("rootWeak"), target = {}, a = { value: null }, b = { value: target };
  assert.equal(weak.variable.Copy(weak, a, b, "value", null), true);
  assert.ok(a.value === target, "the weak copy holds the source's target");

  const script = row("scriptCallback");
  assert.equal(script.variable.Copy(script, {}, { value: callback }, "value", null), false, "SCRIPTCALLBACK has no Copy: Carbon's default fails");
});

test("a pointer copy fails on a null source and clears the destination (BlueVariable.cpp:417-438)", () =>
{
  const pointer = row("rootRef");
  const dst = { value: {} };
  assert.equal(pointer.variable.Copy(pointer, dst, { value: null }, "value", { CopyTo: () => ({}) }), false);
  assert.ok(dst.value === null, "the destination is cleared");

  const copy = {};
  assert.equal(pointer.variable.Copy(pointer, dst, { value: {} }, "value", { CopyTo: () => copy }), true);
  assert.ok(dst.value === copy, "the destination holds the copy");
});

/** The read differences A3 takes: Carbon's extraction. BOOL takes any int (BlueExtractBool, BlueExtractArgument.cpp:54-66);
 * BYTE and SHORT cast with no range check (BlueVariable.cpp:945-953, :974-982); a shared string keeps a NUL, as std::string
 * does (BlueVariable.cpp:1020-1027). */
const EXPECTED_READ_DIFFERENCES = [
  'boolean 0: handler refused, variable false',
  'boolean 1: handler refused, variable true',
  'boolean -1: handler refused, variable true',
  'boolean 255: handler refused, variable true',
  'boolean 256: handler refused, variable true',
  'boolean -129: handler refused, variable true',
  'boolean 70000: handler refused, variable true',
  'boolean 2147483648: handler refused, variable true',
  'boolean -2147483649: handler refused, variable true',
  'boolean 4294967296: handler refused, variable true',
  'boolean 9007199254740992: handler refused, variable true',
  'int8 255: handler refused, variable -1',
  'int8 256: handler refused, variable 0',
  'int8 -129: handler refused, variable 127',
  'int8 70000: handler refused, variable 112',
  'int8 2147483648: handler refused, variable 0',
  'int8 -2147483649: handler refused, variable -1',
  'int8 4294967296: handler refused, variable 0',
  'int8 9007199254740992: handler refused, variable 0',
  'uint8 -1: handler refused, variable 255',
  'uint8 256: handler refused, variable 0',
  'uint8 -129: handler refused, variable 127',
  'uint8 70000: handler refused, variable 112',
  'uint8 2147483648: handler refused, variable 0',
  'uint8 -2147483649: handler refused, variable 255',
  'uint8 4294967296: handler refused, variable 0',
  'uint8 9007199254740992: handler refused, variable 0',
  'int16 70000: handler refused, variable 4464',
  'int16 2147483648: handler refused, variable 0',
  'int16 -2147483649: handler refused, variable -1',
  'int16 4294967296: handler refused, variable 0',
  'int16 9007199254740992: handler refused, variable 0',
  'uint16 -1: handler refused, variable 65535',
  'uint16 -129: handler refused, variable 65407',
  'uint16 70000: handler refused, variable 4464',
  'uint16 2147483648: handler refused, variable 0',
  'uint16 -2147483649: handler refused, variable 65535',
  'uint16 4294967296: handler refused, variable 0',
  'uint16 9007199254740992: handler refused, variable 0',
  'sharedString "a\\u0000b": handler "a", variable "a\\u0000b"',
  'sharedStringW "a\\u0000b": handler "a", variable "a\\u0000b"'
];

/** The equality differences A3 takes: a script object or callback compares by identity (ours, @adapted; Carbon has no
 * AreEqual for PYOBJECTPTR or SCRIPTCALLBACK). */
const EXPECTED_EQUAL_DIFFERENCES = [
  'pyObject fn fn: handler false, variable true',
  'scriptCallback fn fn: handler false, variable true'
];
