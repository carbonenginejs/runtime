import assert from "node:assert/strict";
import test from "node:test";
import { Tr2MeshBase } from "../../npm/dist/trinity/index.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";

/**
 * A mesh whose geometry carries two joint bindings with unit boxes, and a box of its own for the fallback.
 * @returns {Tr2MeshBase}
 */
function createMesh()
{
  const mesh = new Tr2MeshBase();
  const jointBindings = [
    { name: "bound", obbMin: [ -1, -1, -1 ], obbMax: [ 1, 1, 1 ] },
    { name: "unbound", obbMin: [ -1, -1, -1 ], obbMax: [ 1, 1, 1 ] }
  ];
  mesh.GetGeometryResource = () => ({
    GetMeshData: () => ({ jointBindings }),
    GetBoundingBox: (_meshIndex, min, max) =>
    {
      min.set([ -5, -5, -5 ]);
      max.set([ 5, 5, 5 ]);
      return true;
    }
  });
  // The geometry has arrived, so the box is cached as Tr2Mesh.RebuildCachedData caches it.
  mesh.CacheBounds();
  return mesh;
}

test("an unbound joint (0xffffffff) adds nothing to the skinned bounds (Carbon bug, Tr2MeshBase.cpp:231,240)", () =>
{
  const mesh = createMesh();
  mesh._jointMappingAnimRig = new Uint32Array([ 0, 0xffffffff ]);
  const boneTransforms = [ mat4.fromTranslation(mat4.create(), [ 10, 0, 0 ]) ];

  const bounds = mesh.GetBounds(boneTransforms, null, 0, null, 0, { min: new Float32Array(3), max: new Float32Array(3) });

  assert.deepEqual(Array.from(bounds.min), [ 9, -1, -1 ]);
  assert.deepEqual(Array.from(bounds.max), [ 11, 1, 1 ]);
});

test("a mesh with no bound joint falls back to the geometry's box", () =>
{
  const mesh = createMesh();
  mesh._jointMappingAnimRig = new Uint32Array([ 0xffffffff, 0xffffffff ]);
  const boneTransforms = [ mat4.create() ];

  const bounds = mesh.GetBounds(boneTransforms, null, 0, null, 0, { min: new Float32Array(3), max: new Float32Array(3) });

  assert.deepEqual(Array.from(bounds.min), [ -5, -5, -5 ]);
  assert.deepEqual(Array.from(bounds.max), [ 5, 5, 5 ]);
});
