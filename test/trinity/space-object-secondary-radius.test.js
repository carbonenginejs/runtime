// EveSpaceObject2::UpdateSyncronous (EveSpaceObject2.cpp:612-622): while its secondary lighting radius is 0 and its
// mesh's geometry is good, a space object takes the radius of a sphere with its bounding box's volume, once.
import test from "node:test";
import assert from "node:assert/strict";
import { EveSpaceObject2, EveUpdateContext, Tr2Mesh } from "../../npm/dist/trinity/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/index.js";
import { prepareResourceFixture } from "../support/resourceFixtures.js";

/** A space object whose mesh holds one good geometry with the given box. */
function objectWithBox(min, max)
{
  const geometry = new TriGeometryRes();
  geometry.ReadCMFFile({ meshes: [ { bounds: { min, max } } ], skeletons: [], animations: [] });
  prepareResourceFixture(geometry);
  const mesh = new Tr2Mesh();
  mesh.SetGeometryRes(geometry);
  const object = new EveSpaceObject2();
  object.mesh = mesh;
  return { object, geometry };
}

test("the secondary lighting radius is the sphere of the bounding box's volume", () =>
{
  const { object } = objectWithBox([ -1, -2, -3 ], [ 1, 2, 3 ]);
  assert.equal(object.secondaryLightingSphereRadius, 0);

  object.UpdateSyncronous(new EveUpdateContext());

  // A 2 x 4 x 6 box: volume 48, so r = (48 / 4 * 3 / pi)^(1/3).
  assert.ok(Math.abs(object.secondaryLightingSphereRadius - Math.cbrt(48 / 4 * 3 / Math.PI)) < 1e-12);
});

test("a radius already set is kept, and nothing is computed before the geometry is good", () =>
{
  const set = objectWithBox([ -1, -1, -1 ], [ 1, 1, 1 ]).object;
  set.secondaryLightingSphereRadius = 7;
  set.UpdateSyncronous(new EveUpdateContext());
  assert.equal(set.secondaryLightingSphereRadius, 7, "cpp:612 only while it is 0");

  const { object, geometry } = objectWithBox([ -1, -1, -1 ], [ 1, 1, 1 ]);
  geometry._isGood = false;
  object.UpdateSyncronous(new EveUpdateContext());
  assert.equal(object.secondaryLightingSphereRadius, 0);
});
