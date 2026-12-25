// Incarna's dirty state on the interior's skinned object (trinity 24d033fa~1, Interior/Tr2IntSkinnedObject.cpp): what
// marks it dirty.
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";

test("a skinned object starts dirty, and a new position, rotation, scaling or explicit bound marks it again", () =>
{
  const object = new Tr2IntSkinnedObject();
  assert.equal(object.IsDirty(), true, "dirty when made");

  object.SetDirtyFlag(false);
  object.SetPosition([ 1, 2, 3 ]);
  assert.equal(object.IsDirty(), true, "a new position");

  object.SetDirtyFlag(false);
  object.SetPosition([ 1, 2, 3 ]);
  assert.equal(object.IsDirty(), false, "the position it last applied leaves it clean");

  object.SetDirtyFlag(false);
  object.SetRotation([ 0, Math.SQRT1_2, 0, Math.SQRT1_2 ]);
  assert.equal(object.IsDirty(), true, "a new rotation");

  object.SetDirtyFlag(false);
  object.SetScaling([ 2, 2, 2 ]);
  assert.equal(object.IsDirty(), true, "a new scaling");

  for (const member of [ "useExplicitBounds", "explicitMinBounds", "explicitMaxBounds" ])
  {
    object.SetDirtyFlag(false);
    object.OnModified(member);
    assert.equal(object.IsDirty(), true, member);
  }

  // With no model its box is not ready, so it does not enter the scene and stays as it was.
  object.SetDirtyFlag(false);
  assert.equal(object.AddToScene(null), false);
  assert.equal(object.IsDirty(), false);
});
