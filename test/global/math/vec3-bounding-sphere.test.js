import assert from "node:assert/strict";
import test from "node:test";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";

// Carbon's ComputeBoundingSphere (math/src/Vector3.cpp:7-43): the mean of the positions is the centre and the largest
// distance from it the radius, reading every `stride` floats; no positions give a zero centre and radius.

test("computeBoundingSphereCarbon takes the mean as the centre and the farthest position as the radius", () =>
{
  // Two positions 7 floats apart, as a line set packs position and colour.
  const records = [ 1, 0, 0, 9, 9, 9, 9, -3, 4, 0, 9, 9, 9, 9 ];
  const center = vec3.create();

  const radius = vec3.computeBoundingSphereCarbon(center, records, 2, 7);

  assert.deepEqual(Array.from(center), [ -1, 2, 0 ]);
  assert.equal(radius, Math.sqrt(8));
});

test("computeBoundingSphereCarbon gives a zero centre and radius for no positions", () =>
{
  const center = vec3.fromValues(5, 5, 5);

  assert.equal(vec3.computeBoundingSphereCarbon(center, [], 0, 7), 0);
  assert.deepEqual(Array.from(center), [ 0, 0, 0 ]);
});
