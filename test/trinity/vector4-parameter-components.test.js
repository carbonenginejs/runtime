import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Vector4Parameter } from "../../npm/dist/trinity/shader/parameter/Tr2Vector4Parameter.js";
import { num } from "../../npm/dist/global/math/num.js";

test("GetX…GetW take only their own component from the reroute destination (Tr2Vector4Parameter.cpp:105-167)", () =>
{
  const parameter = new Tr2Vector4Parameter();
  parameter.value.set([ 1, 2, 3, 4 ]);
  parameter._reroutedValue = new Float32Array([ 5, 6, 7, 8 ]);
  assert.equal(parameter.GetW(), 8);
  assert.deepEqual([ ...parameter.value ], [ 1, 2, 3, 8 ], "only w is refreshed");
  assert.equal(parameter.y, 6, "the y property reads through GetY");
});

test("SetX…SetW write only their own component, to the reroute destination too (Tr2Vector4Parameter.cpp:177-251)", () =>
{
  const parameter = new Tr2Vector4Parameter();
  parameter.value.set([ 1, 2, 3, 4 ]);
  parameter._reroutedValue = new Float32Array([ 5, 6, 7, 8 ]);
  parameter.SetZ(9);
  assert.deepEqual([ ...parameter._reroutedValue ], [ 5, 6, 9, 8 ]);
  parameter.w = 0.25;
  assert.deepEqual([ ...parameter.value ], [ 1, 2, 9, 0.25 ], "the w property writes through SetW");
});

test("on an sRGB constant a colour component is gamma-converted into the mirror, and w is copied (CE-496)", () =>
{
  const parameter = new Tr2Vector4Parameter();
  assert.deepEqual([ ...parameter.linearValue ], [ 1, 1, 1, 1 ], "Carbon's (1, 1, 1, 1)");
  parameter.isSrgb = true;
  parameter.SetX(0.5);
  assert.equal(parameter.linearValue[0], Math.fround(num.gammaToLinearCarbon(0.5)));
  parameter.SetW(0.25);
  assert.equal(parameter.linearValue[3], 0.25, "Carbon's SetW would leave the old alpha here");
  const out = new Float32Array(4);
  parameter.CopyValueToEffect(0, out, 16, null);
  assert.equal(out[3], 0.25, "the upload carries the new alpha");
});
