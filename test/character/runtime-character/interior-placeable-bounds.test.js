// Tr2InteriorPlaceable's bounds, as Carbon's: an overriding box, else the placeable resource's once ready
// (Tr2InteriorPlaceable.cpp:81-96); the world box through the transform's corners (:126-137); readiness (:149-152);
// AddToScene (:65-75) and IsInFrustum (:636-645). RebuildVolume fills the bounding sphere from the box, where
// Carbon's keeps nothing (Carbon known defect CE-383, fixed in the port).
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2InteriorPlaceable } from "../../../npm/dist/character/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";

/** A frustum that records the box it was asked about. */
function Frustum(visible)
{
  const asked = [];
  return { asked, IsBoxVisible__BoundsMinMax: (min, max) => { asked.push([ ...min, ...max ]); return visible; } };
}

test("a placeable without a box or resource is not ready, joins no scene and is never in the frustum", () =>
{
  const placeable = new Tr2InteriorPlaceable();
  assert.equal(placeable.IsBoundingBoxReady(), false);
  assert.equal(placeable.AddToScene(null), false);
  const frustum = Frustum(true), out = mat4.create();
  assert.equal(placeable.IsInFrustum(frustum, out), false);
  assert.equal(frustum.asked.length, 0);
  assert.deepEqual(placeable.GetBoundingBoxInLocalSpace(), { min: vec3.create(), max: vec3.create() });
});

test("an overriding box is the local box; the world box and the frustum test go through the transform", () =>
{
  const placeable = new Tr2InteriorPlaceable();
  mat4.fromTranslation(placeable.transform, [ 10, 0, 0 ]);
  placeable.BoundingBoxOverride(vec3.fromValues(-1, -2, -3), vec3.fromValues(1, 2, 3));
  assert.equal(placeable.IsBoundingBoxReady(), true);
  assert.deepEqual(Array.from(placeable.GetBoundingBoxInLocalSpace().min), [ -1, -2, -3 ]);
  const world = placeable.GetBoundingBoxInWorldSpace();
  assert.deepEqual([ ...world.min, ...world.max ], [ 9, -2, -3, 11, 2, 3 ]);

  const frustum = Frustum(true), out = mat4.create();
  assert.equal(placeable.IsInFrustum(frustum, out), true);
  assert.deepEqual(frustum.asked, [ [ 9, -2, -3, 11, 2, 3 ] ]);
  assert.equal(out[12], 10, "the transform is written when there is a box");
  assert.equal(placeable.AddToScene(null), true);

  // RebuildVolume fills the sphere from the box, as BoundingSphereFromBox does (Utilities/BoundingSphere.cpp:182-197);
  // Carbon's keeps nothing (CE-383, fixed in the port). The box is local, so the centre is the origin.
  assert.deepEqual(Array.from(placeable.boundingSphereCenter), [ 0, 0, 0 ]);
  assert.ok(Math.abs(placeable.boundingSphere[3] - Math.sqrt(4 + 16 + 36) / 2) < 1e-5, "the radius is half the diagonal");

  placeable.BoundingBoxReset();
  assert.equal(placeable.IsBoundingBoxReady(), false, "without a resource, a reset leaves no box");
  assert.deepEqual(Array.from(placeable.boundingSphere), [ 0, 0, 0, 0 ], "and no sphere: the zero sphere a placeable starts with");
});
