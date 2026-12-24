// TriValueBinding copies through one function that DetermineCopyFunc picks from the two members' types
// (TriValueBinding.cpp:484-805). Each case binds a pair, checks the value with a scale and offset, and that a second
// copy of the same value reports no change (each copy function returns whether the destination changed, :105-306).
import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import { Tr2Vector2Parameter, Tr2Vector4Parameter, TriValueBinding } from "../../npm/dist/trinity/index.js";

const blueUrl = new URL("../../npm/dist/blue/index.js", import.meta.url).href;
const beUrl = new URL("../../npm/dist/blue/exposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../npm/dist/blue/exposure/index.js", import.meta.url).href;

/** Compiles decorated source as the build does (2023-11 decorators) and imports it. */
function load(source)
{
  const header = `import { IRoot, INotify } from ${JSON.stringify(blueUrl)};
import { exposure as be } from ${JSON.stringify(beUrl)}; import { type } from ${JSON.stringify(schemaUrl)};\n`;
  const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { BindingCopyValues } = await load(`
  @be.define({ name: "BindingCopyValues", inherit: [ INotify ], interfaces: [ INotify ], chainTo: IRoot,
    members: [
      [ be.ATTR, "byteValue", be.READWRITE ],
      [ be.ATTR, "boolValue", be.READWRITE ],
      [ be.ATTR, "shortValue", be.READWRITE ],
      [ be.ATTR, "longValue", be.READWRITE ],
      [ be.ATTR, "ulongValue", be.READWRITE ],
      [ be.ATTR, "floatValue", be.READWRITE ],
      [ be.ATTR, "notifiedValue", be.READWRITE | be.NOTIFY ],
      [ be.ATTR, "doubleValue", be.READWRITE ],
      [ be.ATTR, "int64Value", be.READWRITE ],
      [ be.ATTR, "vector2", be.READWRITE ],
      [ be.ATTR, "vector3", be.READWRITE ],
      [ be.ATTR, "vector4", be.READWRITE ],
      [ be.ATTR, "matrix", be.READWRITE ]
    ] })
  export class BindingCopyValues extends INotify
  {
    @type.uint8
    byteValue = 0;

    @type.boolean
    boolValue = false;

    @type.int16
    shortValue = 0;

    @type.int32
    longValue = 0;

    @type.uint32
    ulongValue = 0;

    @type.float32
    floatValue = 0;

    @type.float32
    notifiedValue = 0;

    @type.float64
    doubleValue = 0;

    @type.int64
    int64Value = 0n;

    @type.vec2
    vector2 = new Float32Array(2);

    @type.vec3
    vector3 = new Float32Array(3);

    @type.vec4
    vector4 = new Float32Array(4);

    @type.mat4
    matrix = new Float32Array(16);

    modified = [];

    OnModified(member)
    {
      this.modified.push(member);
      return true;
    }
  }
`);

/** A strong binding between two members, initialized. */
function bind(source, sourceAttribute, destination, destinationAttribute, scale = 1, offset = [ 0, 0, 0, 0 ])
{
  const binding = new TriValueBinding();
  binding.SetSource(sourceAttribute, source);
  binding.SetDestination(destinationAttribute, destination);
  binding.scale = scale;
  binding.offset.set(offset);
  binding.Initialize();
  assert.equal(binding.IsValid(), true, `${sourceAttribute} -> ${destinationAttribute} has a copy function`);
  return binding;
}

/** Copies once, which changes the destination, then again, which does not. */
function copyTwice(binding)
{
  assert.equal(binding.CopyValue(), true, "the first copy changes the destination");
  assert.equal(binding.CopyValue(), false, "copying the same value again changes nothing");
}

/** The messages logged at a level while `run` runs. */
function logged(type, run)
{
  const messages = [];
  const sink = (channel, logType, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(sink, type);
  try
  {
    run();
  }
  finally
  {
    CcpLog.UnregisterLogEcho(sink);
  }
  return messages;
}

test("Copy<int64_t>: an int64 copies unchanged, scale and offset not applied", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.int64Value = 2n ** 40n;
  copyTwice(bind(source, "int64Value", destination, "int64Value", 3, [ 1, 0, 0, 0 ]));
  assert.equal(destination.int64Value, 2n ** 40n);
});

test("Copy<float, bool>: a float copies as a bool, true when not zero, scale not applied", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.floatValue = 0.25;
  const binding = bind(source, "floatValue", destination, "boolValue", 0);
  copyTwice(binding);
  assert.equal(destination.boolValue, true);
  source.floatValue = 0;
  assert.equal(binding.CopyValue(), true);
  assert.equal(destination.boolValue, false);
});

test("Copy<Matrix>: sixteen floats copy unchanged, scale and offset not applied", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  for (let i = 0; i < 16; i++) source.matrix[i] = i + 1;
  copyTwice(bind(source, "matrix", destination, "matrix", 2, [ 1, 1, 1, 1 ]));
  assert.deepEqual(Array.from(destination.matrix), Array.from(source.matrix));
});

test("TransformAndCopy<uint8_t>: a byte is scaled, offset and cast to an unsigned byte", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.byteValue = 10;
  const binding = bind(source, "byteValue", destination, "byteValue", 2, [ 5, 0, 0, 0 ]);
  copyTwice(binding);
  assert.equal(destination.byteValue, 25);
  source.byteValue = 200;
  binding.CopyValue();
  assert.equal(destination.byteValue, (200 * 2 + 5) & 0xff);
});

test("TransformAndCopy<bool>: a bool is scaled, offset and true when not zero", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.boolValue = true;
  const binding = bind(source, "boolValue", destination, "boolValue");
  copyTwice(binding);
  assert.equal(destination.boolValue, true);
  binding.scale = 0;
  assert.equal(binding.CopyValue(), true);
  assert.equal(destination.boolValue, false);
});

test("TransformAndCopy<int16_t>: a short is scaled, offset and cast to 16 bits", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.shortValue = 100;
  const binding = bind(source, "shortValue", destination, "shortValue", 3, [ -1, 0, 0, 0 ]);
  copyTwice(binding);
  assert.equal(destination.shortValue, 299);
  source.shortValue = 20000;
  binding.scale = 2;
  binding.CopyValue();
  assert.equal(destination.shortValue, 39999 - 65536);
});

test("TransformAndCopy<int32_t>: a long is scaled, offset and truncated toward zero", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.longValue = 7;
  const binding = bind(source, "longValue", destination, "longValue", 0.5);
  copyTwice(binding);
  assert.equal(destination.longValue, 3);
  source.longValue = -7;
  binding.CopyValue();
  assert.equal(destination.longValue, -3);
});

test("TransformAndCopy<float>: a float is scaled, offset and rounded to a float, so an equal float copies no change", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.floatValue = 0.1;
  copyTwice(bind(source, "floatValue", destination, "floatValue", 3, [ 0.25, 0, 0, 0 ]));
  assert.equal(destination.floatValue, Math.fround(0.1 * 3 + 0.25));
});

test("TransformAndCopy<double, float>: a double is scaled, offset and rounded to a float", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.doubleValue = 0.1;
  copyTwice(bind(source, "doubleValue", destination, "floatValue", 2, [ 0.5, 0, 0, 0 ]));
  assert.equal(destination.floatValue, Math.fround(0.1 * 2 + 0.5));
});

test("TransformAndCopy<double, double, double>: a double is scaled and offset as a double", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.doubleValue = 0.1;
  copyTwice(bind(source, "doubleValue", destination, "doubleValue", 3, [ 0.2, 0, 0, 0 ]));
  // The offset is a float vector (TriValueBinding.h:87), so 0.2 arrives as its float.
  assert.equal(destination.doubleValue, 0.1 * 3 + Math.fround(0.2));
});

test("TransformAndCopy<float, double, double>: a float copies into a double", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.floatValue = 0.5;
  copyTwice(bind(source, "floatValue", destination, "doubleValue", 2, [ 0.25, 0, 0, 0 ]));
  assert.equal(destination.doubleValue, 1.25);
});

test("TransformAndCopyVector<Vector2/3/4>: each component is scaled and offset by its own offset", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.vector4.set([ 1, 2, 3, 4 ]);
  source.vector3.set([ 1, 2, 3 ]);
  source.vector2.set([ 1, 2 ]);
  copyTwice(bind(source, "vector4", destination, "vector4", 2, [ 0.5, 1, 1.5, 2 ]));
  assert.deepEqual(Array.from(destination.vector4), [ 2.5, 5, 7.5, 10 ]);
  copyTwice(bind(source, "vector3", destination, "vector3", 2, [ 0.5, 1, 1.5, 2 ]));
  assert.deepEqual(Array.from(destination.vector3), [ 2.5, 5, 7.5 ]);
  copyTwice(bind(source, "vector2", destination, "vector2", 2, [ 0.5, 1, 1.5, 2 ]));
  assert.deepEqual(Array.from(destination.vector2), [ 2.5, 5 ]);
});

test("TransformAndCopyVector: a smaller source fills the front of a larger destination, a larger one is cut", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.vector2.set([ 1, 2 ]);
  destination.vector4.set([ 9, 9, 9, 9 ]);
  copyTwice(bind(source, "vector2", destination, "vector4"));
  assert.deepEqual(Array.from(destination.vector4), [ 1, 2, 9, 9 ]);
  source.vector4.set([ 5, 6, 7, 8 ]);
  copyTwice(bind(source, "vector4", destination, "vector3"));
  assert.deepEqual(Array.from(destination.vector3), [ 5, 6, 7 ]);
});

test("ExtractMatrixPos3 and ExtractMatrixPos4: a matrix into a smaller vector copies its last row", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  for (let i = 0; i < 16; i++) source.matrix[i] = i;
  copyTwice(bind(source, "matrix", destination, "vector3", 2, [ 1, 1, 1, 1 ]));
  assert.deepEqual(Array.from(destination.vector3), [ 25, 27, 29 ]);
  copyTwice(bind(source, "matrix", destination, "vector4", 1, [ 0, 0, 0, 1 ]));
  assert.deepEqual(Array.from(destination.vector4), [ 12, 13, 14, 16 ]);
});

test("Copy32BitFloatToVector3 and Copy32BitFloatToVector4: one float fills every component, each with its offset", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.floatValue = 2;
  copyTwice(bind(source, "floatValue", destination, "vector3", 3, [ 0, 1, 2, 3 ]));
  assert.deepEqual(Array.from(destination.vector3), [ 6, 7, 8 ]);
  copyTwice(bind(source, "floatValue", destination, "vector4", 3, [ 0, 1, 2, 3 ]));
  assert.deepEqual(Array.from(destination.vector4), [ 6, 7, 8, 9 ]);
  // A named source component (TriValueBinding.cpp:546-557).
  source.vector4.set([ 0, 0, 0, 5 ]);
  copyTwice(bind(source, "vector4.w", destination, "vector3"));
  assert.deepEqual(Array.from(destination.vector3), [ 5, 5, 5 ]);
});

test("named components copy one float: component to component, scalar to component, component to scalar", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.vector4.set([ 1, 2, 3, 4 ]);
  copyTwice(bind(source, "vector4.y", destination, "vector3.b", 2, [ 1, 0, 0, 0 ]));
  assert.deepEqual(Array.from(destination.vector3), [ 0, 0, 5 ]);
  source.floatValue = 7;
  copyTwice(bind(source, "floatValue", destination, "vector4.a"));
  assert.deepEqual(Array.from(destination.vector4), [ 0, 0, 0, 7 ]);
  copyTwice(bind(source, "vector4.z", destination, "floatValue"));
  assert.equal(destination.floatValue, 3);
  copyTwice(bind(source, "vector4.x", destination, "doubleValue", 1, [ 0.5, 0, 0, 0 ]));
  assert.equal(destination.doubleValue, 1.5);
});

test("a NOTIFY destination member is told once when a copy changes it, and not when nothing changed", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.floatValue = 4;
  copyTwice(bind(source, "floatValue", destination, "notifiedValue"));
  assert.deepEqual(destination.modified, [ "notifiedValue" ]);
});

test("a rerouted destination is written at the named component, and again after it moves", () =>
{
  const source = new BindingCopyValues(), destination = new Tr2Vector4Parameter();
  source.floatValue = 3;
  const binding = bind(source, "floatValue", destination, "value.y");
  copyTwice(binding);
  assert.equal(destination.GetDestination().dest[1], 3);
  const view = new Float32Array(4);
  destination.SetDestination(view, 16);
  source.floatValue = 6;
  assert.equal(binding.CopyValue(), true);
  assert.equal(view[1], 6);
});

test("a two-float copy needs 8 bytes, so a Tr2Vector2Parameter destination is written through its storage (CE-481)", () =>
{
  const source = new BindingCopyValues(), destination = new Tr2Vector2Parameter();
  source.vector2.set([ 1, 2 ]);
  let binding = null;
  assert.deepEqual(logged(CcpLog.LogType.LOGTYPE_WARN, () => { binding = bind(source, "vector2", destination, "value"); }), []);
  const view = new Float32Array(2);
  destination.SetDestination(view, 8);
  copyTwice(binding);
  assert.deepEqual(Array.from(view), [ 1, 2 ]);
});

test("DetermineCopyFunc's refusals log and leave no copy function", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  const refuse = (sourceAttribute, destinationAttribute) =>
  {
    const binding = new TriValueBinding();
    binding.SetSource(sourceAttribute, source);
    binding.SetDestination(destinationAttribute, destination);
    binding.Initialize();
    assert.equal(binding.IsValid(), false);
  };

  assert.deepEqual(logged(CcpLog.LogType.LOGTYPE_ERR, () => refuse("floatValue.x", "floatValue")),
    [ "TriValueBinding \"\": float swizzle (.xyzw) on a non-array source value \"floatValue\"" ]);
  assert.deepEqual(logged(CcpLog.LogType.LOGTYPE_ERR, () => refuse("ulongValue", "ulongValue")),
    [ "TriValueBinding: Unknown blue type in member ulongValue" ]);
  assert.deepEqual(logged(CcpLog.LogType.LOGTYPE_WARN, () => refuse("byteValue", "floatValue")),
    [ "TriValueBinding: Source and destination types don't match" ]);
  // One component into a two-float vector matches no branch, and Carbon logs nothing (TriValueBinding.cpp:537-558).
  assert.deepEqual(logged(CcpLog.LogType.LOGTYPE_WARN, () => refuse("vector4.x", "vector2")), []);
});

test("an unrecognized suffix binds the member before the dot, as Carbon's GetItemOffset leaves it", () =>
{
  const source = new BindingCopyValues(), destination = new BindingCopyValues();
  source.floatValue = 2;
  copyTwice(bind(source, "floatValue.q", destination, "floatValue"));
  assert.equal(destination.floatValue, 2);
});
