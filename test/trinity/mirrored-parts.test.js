import assert from "node:assert/strict";
import test from "node:test";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { TriBatchType } from "../../npm/dist/global/consts/graphics/index.js";
import { EveChildMesh, EveEffectRoot2, EveModularObjectModifier, EveStation2 } from "../../npm/dist/trinity/index.js";
import { Tr2MeshArea, TriRenderBatchAccumulator } from "../../npm/dist/trinity/core/index.js";
import { Tr2Mesh } from "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { EveChildUpdateParams } from "../../npm/dist/trinity/eve/EveChildUpdateParams.js";
import { EveMeshOverlayEffect } from "../../npm/dist/trinity/eve/overlays/EveMeshOverlayEffect.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";
import { FixtureEffect } from "../support/fixtureEffect.js";
import { MainStubContext } from "../support/stubContext.js";

// The batch builders realize a LOD's allocations through the main-thread context, so it needs a device.
MainStubContext();

// A part placed with a negative scale is mirrored: its triangles wind the other way, and its scale and rotation have to
// be told apart without the reflection going into the rotation.

const MIRRORED = mat4.fromRotationTranslationScale(mat4.create(), [ 0, 0, 0, 1 ], [ 4, 5, 6 ], [ -2, 2, 2 ]);

/** One mesh of two triangles, one area. */
function Geometry()
{
  const geometry = new TriGeometryRes();
  geometry.ReadCMFFile({
    meshes: [ {
      decl: [ { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ],
      vertex: { position: [ 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0 ] },
      indices: [ { faces: [ 0, 1, 2, 0, 2, 3 ] } ],
      areas: [ { firstElement: 0, elementCount: 2 } ]
    } ]
  });
  geometry._SetGood(true);
  return geometry;
}

test("a mirrored part's bounding radius scales by the size of its scale (EveModularObjectModifier.cpp:194-196)", async () =>
{
  const object = new EveStation2();
  object.Initialize();
  const modifier = new EveModularObjectModifier().Create(object, {
    BuildChild(target)
    {
      target.SetBoundingSphereInformation([ 1, 0, 0, 2 ]);
      return true;
    }
  });
  const id = await modifier.AddHull("hull", "faction", "race", [ 0, 0, 0 ], [ 0, 0, 0, 1 ], [ 1, 1, 1 ]);

  modifier.SetTransform(id, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], [ -3, -3, -3 ]);

  const part = modifier._GetPart(id);
  assert.deepEqual(Array.from(part.boundingSphere), [ -3, 0, 0, 6 ]);
});

test("AddHull hands the SOF the part's scale, rotation and position (EveModularObjectModifier.cpp:99)", async t =>
{
  const object = new EveStation2();
  object.Initialize();
  const sof = { BuildChild: () => true };
  const build = t.mock.method(sof, "BuildChild");
  const modifier = new EveModularObjectModifier().Create(object, sof);

  const id = await modifier.AddHull("hull", "faction", "race", [ 1, 2, 3 ], [ 0, 0, 1, 0 ], [ -1, 1, 1 ]);

  assert.deepEqual(build.mock.calls[0].arguments, [ object, "hull:faction:race", id, [ -1, 1, 1 ], [ 0, 0, 1, 0 ], [ 1, 2, 3 ] ]);
});

test("an effect root given a mirrored transform keeps a proper rotation (EveEffectRoot2.cpp:723-726)", () =>
{
  const root = new EveEffectRoot2();
  root.SetTransform(MIRRORED);
  assert.deepEqual(Array.from(root.scaling), [ -2, 2, 2 ]);
  assert.deepEqual(Array.from(root.rotation), [ 0, 0, 0, 1 ]);
  assert.deepEqual(Array.from(root.translation), [ 4, 5, 6 ]);
});

test("a child mesh reverses its winding once its world transform mirrors (EveChildMesh.cpp:990)", () =>
{
  const mesh = new EveChildMesh();
  const params = new EveChildUpdateParams();
  mesh.UpdateAsyncronous({}, params);
  assert.equal(mesh._reverseWinding, false);
  mat4.copy(params.localToWorldTransform, MIRRORED);
  mesh.UpdateAsyncronous({}, params);
  assert.equal(mesh._reverseWinding, true);
});

test("a mirrored mesh's batch realizes its LOD and carries the reversed winding, as an unmirrored one does", () =>
{
  const geometry = Geometry();
  geometry.IsGood = () => true;
  const mesh = new Tr2Mesh();
  mesh.GetGeometryResource = () => geometry;
  const area = new Tr2MeshArea();
  area.SetMaterial(FixtureEffect({ id: "hull" }));
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area);
  assert.equal(geometry.GetMeshLod__LodIndex(0, 0).allocationsValid, false);

  for (const reverseWinding of [ false, true ])
  {
    const batches = new TriRenderBatchAccumulator();
    mesh.GetBatches(batches, mesh.GetAreas(TriBatchType.TRIBATCHTYPE_OPAQUE), null, Infinity, reverseWinding);
    assert.deepEqual(batches.GetBatches().map(batch => batch.geometrySource.reversed), [ reverseWinding ]);
  }
  assert.equal(geometry.GetMeshLod__LodIndex(0, 0).allocationsValid, true, "the batch was built with the LOD's buffers");
});

test("overlays draw with the winding they are given (EveMeshOverlayEffect.cpp:318-423)", () =>
{
  const geometry = Geometry();
  const lod = geometry.GetMeshLod__LodIndex(0, 0);
  const effect = FixtureEffect({ id: "overlay" });
  const blocks = [ [], [ { startIndex: 0, count: 1 } ] ];
  const overlay = { GetEffects: () => [ effect ], GetType: () => EveMeshOverlayEffect.OverlayType.TYPE_ALL };
  for (const reverseWinding of [ false, true ])
  {
    const batches = new TriRenderBatchAccumulator();
    EveMeshOverlayEffect.emitDamageOverlayBatches(batches, null, effect, blocks, geometry, 0, lod, reverseWinding);
    EveMeshOverlayEffect.emitOverlayBatches(batches, null, TriBatchType.TRIBATCHTYPE_OPAQUE, [ overlay ], blocks, geometry, 0, lod, reverseWinding);
    assert.deepEqual(batches.GetBatches().map(batch => batch.geometrySource.reversed), [ reverseWinding, reverseWinding ]);
  }
});
