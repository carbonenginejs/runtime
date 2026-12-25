import assert from "node:assert/strict";
import { test } from "node:test";
// Composes Blue: a pointer Copy hands the object it replaces to the desMan.
import { blue } from "../../npm/dist/blue/index.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { be } from "../../npm/dist/blue/exposure/index.js";
import { BlueVariable } from "../../npm/dist/blue/exposure/BlueVariable.js";
import { VARTYPE } from "../../npm/dist/blue/exposure/graph/index.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { memberFacts } from "../../npm/dist/blue/exposure/type.js";

// Each row holds its type's BlueVariable, which the values path uses for every leaf value (ConvertFromValues, ConvertToValues).
// A3 took Carbon's extraction where the deleted leaf handlers differed: BOOL takes any int (BlueExtractArgument.cpp:54-66),
// BYTE and SHORT cast with no range check (BlueVariable.cpp:945-953, 974-982), and a script object compares by identity.
// Shared-string NUL preservation is retained current behavior; Carbon's pool truncation is not implemented.

/** The row a typed field of a type makes. */
const row = type => VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: type }, "value") });

const LEAF_TYPES = [
  "float32", "float64", "boolean", "int8", "uint8", "int16", "uint16", "int32", "uint32", "int64", "uint64",
  "string", "wstring", "path", "wpath", "expression", "cstring", "wcstring", "reference", "wreference",
  "sharedString", "sharedStringW", "scriptCallback", "vec2", "vec3", "vec4", "quat", "color", "mat3", "mat4",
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

test("every VARTYPE has a variable with Carbon's four functions and our four (BlueVariable.cpp:1104-1137)", () =>
{
  const methods = [ "AreEqual", "ConvertFromValues", "ConvertToValues", "Copy", "ConvertFromCarbon", "ConvertToCarbon",
    "ConvertFromJSON", "ConvertToJSON" ];
  for (const [ name, type ] of Object.entries(VARTYPE))
  {
    if (name === "VARTYPE_MAX" || name === "VARTYPE_FORCELONG") continue;
    const variable = BlueVariable.getBlueVariableFromVarType(type);
    assert.ok(variable instanceof BlueVariable, name);
    for (const method of methods) assert.equal(typeof variable[method], "function", `${name}.${method}`);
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

/** A Blue object whose class adds nothing but its exposure: IRoot is an interface, so a test needs a class. */
class PlainRoot extends IRoot {}
be.define({ name: "BlueVariablePlainRoot", inherit: [ IRoot ] })(PlainRoot);

// BlueVariable.cpp:419-425: the slot is cleared first, and the old object is released at scope end, after the copy's lock.
test("pointer Copy clears the slot, queries the new object and then releases the copy's lock and the old object", t =>
{
  const pointer = row("rootRef"), events = [];
  const old = new PlainRoot(), copy = new PlainRoot(), dst = { value: old };
  t.mock.method(blue.desMan, "ReleaseChild", (entry, child) =>
  {
    assert.equal(entry, pointer);
    assert.equal(child, old);
    events.push([ "old", dst.value ]);
  });
  copy.Unlock = () => events.push([ "copy", dst.value ]);
  const copier = {
    CopyTo: () => copy,
    _QueryInterface(value, Interface)
    {
      assert.equal(Interface, IRoot);
      assert.equal(dst.value, null, "query runs after the old slot is cleared");
      value.Lock();
      return value;
    },
    _Unlock: value => value.Unlock()
  };
  assert.equal(pointer.variable.Copy(pointer, dst, { value: null }, "value", copier), false);
  assert.equal(dst.value, null);
  assert.deepEqual(events, [ [ "old", null ] ]);

  events.length = 0;
  dst.value = old;
  assert.equal(pointer.variable.Copy(pointer, dst, { value: new PlainRoot() }, "value", copier), true);
  assert.equal(dst.value, copy);
  assert.deepEqual(events, [ [ "copy", copy ], [ "old", copy ] ]);

  events.length = 0;
  dst.value = old;
  copier._QueryInterface = () => null;
  assert.equal(pointer.variable.Copy(pointer, dst, { value: new PlainRoot() }, "value", copier), false);
  assert.equal(dst.value, null);
  assert.deepEqual(events, [ [ "copy", null ], [ "old", null ] ]);
});


test("dictionary STDSTRING and SHAREDSTRING truncate at NUL (CE-258)", () =>
{
  for (const kind of [ "string", "sharedString" ])
  {
    const entry = row(kind);
    for (const value of [ "plain", "α\0suffix", "\0suffix" ])
    {
      const ordinary = { value: "old" }, dictionary = { value: "old" };
      assert.equal(entry.variable.ConvertFromValues(entry, ordinary, "value", value), true, kind);
      assert.equal(ordinary.value, value, `${kind}: retained ordinary assignment preserves NUL`);
      assert.equal(entry.variable.ConvertFromValues(entry, dictionary, "value", value, { extractArgument: true }), true, kind);
      assert.equal(dictionary.value, value.split("\0")[0], `${kind}: dictionary truncates at NUL`);
    }
    const holder = { value: "unchanged" };
    assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", 7, { extractArgument: true }), false, kind);
    assert.equal(holder.value, "unchanged");
  }
  for (const kind of [ "path", "wpath" ])
  {
    const entry = row(kind), holder = { value: "unchanged" };
    for (const options of [ {}, { extractArgument: true } ])
    {
      assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", "valid\0suffix", options), false, kind);
      assert.equal(holder.value, "unchanged", "path checks still see the full input");
    }
  }
});

test("wide dictionary and ordinary string assignment retain current behavior, without claiming shared/wide dictionary parity", () =>
{
  const value = "α\0suffix";
  for (const kind of [ "string", "wstring", "sharedString", "sharedStringW" ])
  {
    const entry = row(kind), holder = { value: "old" };
    assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", value), true, kind);
    assert.equal(holder.value, value, `${kind}: retained ordinary assignment`);
  }
  for (const kind of [ "wstring", "sharedStringW" ])
  {
    const entry = row(kind), holder = { value: "old" };
    assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", value, { extractArgument: true }), true, kind);
    assert.equal(holder.value, value, `${kind}: retained dictionary behavior, donor NUL handling not implemented`);
  }
});
