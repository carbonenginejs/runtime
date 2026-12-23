// The translation, rotation and scaling properties Tr2SkinnedObject and Tr2InteriorPlaceable expose
// (Tr2SkinnedObject_Blue.cpp:42-44, Tr2InteriorPlaceable_Blue.cpp:45-47): each set rebuilds the transform and keeps
// the other two parts (Tr2SkinnedObject.cpp:424-473, Tr2InteriorPlaceable.cpp:410-475).
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2SkinnedObject, Tr2InteriorPlaceable } from "../../../npm/dist/character/index.js";
import { quat } from "../../../npm/dist/global/math/quat.js";

function Close(actual, expected, message)
{
  assert.equal(actual.length, expected.length, message);
  for (let i = 0; i < expected.length; i++) assert.ok(Math.abs(actual[i] - expected[i]) < 1e-5, `${message}: [${i}] ${actual[i]} != ${expected[i]}`);
}

for (const Class of [ Tr2SkinnedObject, Tr2InteriorPlaceable ])
{
  test(`${Class.name} translation, rotation and scaling each keep the other two`, () =>
  {
    const object = new Class();
    const rotation = quat.setAxisAngle(quat.create(), [ 0, 1, 0 ], Math.PI / 3);

    object.translation = [ 1, 2, 3 ];
    object.scaling = [ 2, 3, 4 ];
    object.rotation = rotation;

    Close(Array.from(object.translation), [ 1, 2, 3 ], "the translation");
    Close(Array.from(object.scaling), [ 2, 3, 4 ], "the scale");
    Close(Array.from(object.rotation), Array.from(rotation), "the rotation");

    // A basis element: the X axis is the rotated X scaled by 2 (cos 60 * 2, 0, -sin 60 * 2).
    Close(Array.from(object.transform.subarray(0, 3)), [ 1, 0, -Math.sqrt(3) ], "the X basis");
    Close(Array.from(object.transform.subarray(12, 15)), [ 1, 2, 3 ], "the translation column");
  });
}

test("Tr2InteriorPlaceable skips a set equal to the last one applied (Tr2InteriorPlaceable.cpp:412)", () =>
{
  const placeable = new Tr2InteriorPlaceable();
  placeable.translation = [ 1, 2, 3 ];
  placeable.transform[12] = 9;
  placeable.translation = [ 1, 2, 3 ];
  assert.equal(placeable.transform[12], 9, "the same position again writes nothing");
  placeable.translation = [ 4, 2, 3 ];
  assert.equal(placeable.transform[12], 4);
});
