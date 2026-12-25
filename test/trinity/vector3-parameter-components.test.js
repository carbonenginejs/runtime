import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Vector3Parameter } from "../../npm/dist/trinity/shader/parameter/Tr2Vector3Parameter.js";
import { num } from "../../npm/dist/global/math/num.js";

test("GetX/GetY/GetZ take only their own component from the reroute destination (Tr2Vector3Parameter.cpp:268-312)", () =>
{
  const parameter = new Tr2Vector3Parameter();
  parameter.value.set([ 1, 2, 3 ]);
  parameter._reroutedValue = new Float32Array([ 5, 6, 7 ]);
  assert.equal(parameter.GetY(), 6);
  assert.deepEqual([ ...parameter.value ], [ 1, 6, 3 ], "only y is refreshed");
  assert.equal(parameter.x, 5, "the x property reads through GetX");
});

test("SetX/SetY/SetZ write only their own component, to the reroute destination too (Tr2Vector3Parameter.cpp:322-379)", () =>
{
  const parameter = new Tr2Vector3Parameter();
  parameter.value.set([ 1, 2, 3 ]);
  parameter._reroutedValue = new Float32Array([ 5, 6, 7 ]);
  parameter.SetX(9);
  assert.deepEqual([ ...parameter._reroutedValue ], [ 9, 6, 7 ], "y and z in the destination are left as they are");
  parameter.z = 4;
  assert.deepEqual([ ...parameter.value ], [ 9, 2, 4 ], "the z property writes through SetZ");
});

test("the linear mirror is Carbon's (1, 1, 1) and follows a component only while the constant is sRGB", () =>
{
  const parameter = new Tr2Vector3Parameter();
  assert.deepEqual([ ...parameter.linearValue ], [ 1, 1, 1 ]);
  parameter.SetY(0.5);
  assert.deepEqual([ ...parameter.linearValue ], [ 1, 1, 1 ], "not sRGB: the mirror is not refreshed");
  parameter.isSrgb = true;
  parameter.SetY(0.5);
  assert.equal(parameter.linearValue[1], Math.fround(num.gammaToLinearCarbon(0.5)));
  assert.equal(parameter.linearValue[0], 1, "x is left as it was");
});
