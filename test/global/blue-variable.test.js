import assert from "node:assert/strict";
import { test } from "node:test";
import { BlueVariable } from "../../src/global/blueexposure/BlueVariable.js";
import { VARTYPE } from "../../src/global/graph/index.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { memberFacts } from "../../src/global/blueexposure/type.js";

// Each row holds its type's BlueVariable, which the graph's value operations use for every leaf value (CjsGraph.value*).
// A3 took Carbon's extraction where the deleted leaf handlers differed: BOOL takes any int (BlueExtractArgument.cpp:54-66),
// BYTE and SHORT cast with no range check (BlueVariable.cpp:945-953, 974-982), a shared string keeps a NUL
// (BlueVariable.cpp:1020-1027), and a script object compares by identity.

/** The row a typed field of a type makes. */
const row = type => VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: type }, "value") });

const LEAF_TYPES = [
  "float32", "float64", "boolean", "int8", "uint8", "int16", "uint16", "int32", "uint32", "int64", "uint64",
  "string", "wstring", "path", "wpath", "expression", "cstring", "wcstring", "reference", "wreference",
  "sharedString", "sharedStringW", "pyObject", "scriptCallback", "vec2", "vec3", "vec4", "quat", "color", "mat3", "mat4",
  "float32Array", "vec2d", "vec3d", "vec4d", "float64Array", "vec3i", "int8Array", "uint8Array", "uint8ClampedArray",
  "int16Array", "uint16Array", "int32Array", "uint32Array"
];

const callback = () => 1;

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

