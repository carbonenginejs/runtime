import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2SkinnedObject } from "../../../npm/dist/character/index.js";

test("Incarna GetSkinningMatrixFrameDelay reads the stored delay", () =>
{
  const object = new Tr2SkinnedObject();
  assert.equal(object.GetSkinningMatrixFrameDelay(), 0);
  object.frameDelay = 3;
  assert.equal(object.GetSkinningMatrixFrameDelay(), 3);
});

test("Incarna ExplicitBoundsChanged is an empty hook, which a change of the explicit bounds calls (Tr2SkinnedObject.cpp:904-908 at trinity 24d033fa~1)", () =>
{
  const object = new Tr2SkinnedObject();
  object.explicitMinBounds.set([ 1, 2, 3 ]);
  assert.equal(object._ExplicitBoundsChanged(), undefined);
  assert.deepEqual(Array.from(object.explicitMinBounds), [ 1, 2, 3 ]);
  let calls = 0;
  object._ExplicitBoundsChanged = () => { ++calls; };
  for (const name of [ "useExplicitBounds", "explicitMinBounds", "explicitMaxBounds" ])
  {
    assert.equal(object.OnModified(name), true, name);
  }
  assert.equal(calls, 3);
  assert.equal(object.OnModified("name"), false, "another member does not call it");
  assert.equal(calls, 3);
});
