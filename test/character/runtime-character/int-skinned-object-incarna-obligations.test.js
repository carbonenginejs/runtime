import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";

test("Incarna skinned dynamic states incomplete concrete obligations explicitly", () =>
{
  const object = new Tr2IntSkinnedObject();
  for (const [ name, args, reason ] of [
    [ "IsDirty", [], /dirty state/ ], [ "SetDirtyFlag", [ true ], /dirty state/ ]
  ])
  {
    assert.ok(Object.hasOwn(Tr2IntSkinnedObject.prototype, name), name);
    assert.throws(() => object[name](...args), reason, name);
  }
  // The SH matrices are the storage its space interior's probe blend writes (Interior/Tr2IntSkinnedObject.h:43 at
  // trinity 40395591a~1).
  assert.equal(object.GetRedLightProbeMatrix(), object._SHMatrixRed);
  assert.equal(object.GetGreenLightProbeMatrix(), object._SHMatrixGreen);
  assert.equal(object.GetBlueLightProbeMatrix(), object._SHMatrixBlue);
  assert.equal(object.IsStatic(), false);
  assert.equal(object.IsShadowCaster(), true);
});
