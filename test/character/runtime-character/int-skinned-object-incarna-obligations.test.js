import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";

test("Incarna skinned dynamic's SH matrices are its storage, and it answers as not static and a shadow caster", () =>
{
  const object = new Tr2IntSkinnedObject();
  // The SH matrices are the storage its space interior's probe blend writes (Interior/Tr2IntSkinnedObject.h:43 at
  // trinity 40395591a~1).
  assert.equal(object.GetRedLightProbeMatrix(), object._SHMatrixRed);
  assert.equal(object.GetGreenLightProbeMatrix(), object._SHMatrixGreen);
  assert.equal(object.GetBlueLightProbeMatrix(), object._SHMatrixBlue);
  assert.equal(object.IsStatic(), false);
  assert.equal(object.IsShadowCaster(), true);
});
