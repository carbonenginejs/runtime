import assert from "node:assert/strict";
import { test } from "node:test";

import {
  Tr2MeshBase,
  Tr2MeshArea,
  TriRenderBatchAccumulator,
  Tr2PerObjectData
} from "../../npm/dist/trinity/core/index.js";

import { TriBatchType } from "../../npm/dist/global/consts/graphics/index.js";
import { FixtureEffect } from "../support/fixtureEffect.js";

// Tr2MeshBase IS ABSTRACT. Carbon makes GetGeometryResource pure virtual
// (Tr2MeshBase.h:69), so the base cannot be instantiated there and should not
// be here either. These tests exercise the base's batching, not its geometry,
// so the subclass says exactly that: no geometry. It used to be a bare
// `new GeometrylessMesh()`, which only worked while the base hedged the call to its
// own missing method.
class GeometrylessMesh extends Tr2MeshBase
{
  GetGeometryResource()
  {
    return null;
  }
}

function area(effect, { index = 0, count = 1, reversed = false, display = true } = {})
{
  const meshArea = new Tr2MeshArea();
  meshArea.SetMaterial(FixtureEffect(effect));
  meshArea.SetIndex(index);
  meshArea.SetCount(count);
  meshArea.SetReversed(reversed);
  meshArea.SetDisplay(display);
  return meshArea;
}

test("GetBatches emits one descriptor batch per displayed, materialled area", () =>
{
  const mesh = new GeometrylessMesh();
  mesh.meshIndex = 3;
  const effect = FixtureEffect({ id: "fx" });

  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area(effect, { index: 2, count: 4 }));
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area(effect, { index: 6, count: 2 }));
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area(effect, { display: false }));
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area(null));

  const accumulator = new TriRenderBatchAccumulator();
  const perObjectData = new Tr2PerObjectData();
  perObjectData.SetPickingPointer(7n);

  mesh.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);

  const batches = accumulator.GetBatches();
  assert.equal(batches.length, 2, "hidden and material-less areas are skipped");

  const [ first ] = batches;
  assert.equal(first.material, effect);
  // TriRenderBatch.cpp:75-79: the shader is the material's shader-state interface.
  assert.equal(first.shader, effect.GetShaderStateInterface(), "the batch keys on the material's shader");
  assert.equal(first.objectData, perObjectData);
  assert.equal(first.pickingData, (3 << 8) | 2);
  // Only GetBatches sets it (Tr2MeshBase.cpp:414); CreateGeometryBatch, which
  // the skinned and interior objects call directly, leaves it unset.
  const direct = mesh.CreateGeometryBatch(null, mesh.GetAreas(TriBatchType.TRIBATCHTYPE_OPAQUE)[0], perObjectData);
  assert.equal(direct.pickingData, new first.constructor().pickingData);
  assert.deepEqual(
    {
      meshIndex: first.geometrySource.meshIndex,
      areaIndex: first.geometrySource.areaIndex,
      count: first.geometrySource.count
    },
    { meshIndex: 3, areaIndex: 2, count: 4 }
  );
});

test("GetBatches routes by TriBatchType through GetAreas", () =>
{
  const mesh = new GeometrylessMesh();
  const effect = FixtureEffect({});
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_TRANSPARENT, area(effect));

  const opaque = new TriRenderBatchAccumulator();
  mesh.GetBatches(opaque, TriBatchType.TRIBATCHTYPE_OPAQUE, null);
  assert.equal(opaque.GetBatchCount(), 0, "no opaque areas");

  const transparent = new TriRenderBatchAccumulator();
  mesh.GetBatches(transparent, TriBatchType.TRIBATCHTYPE_TRANSPARENT, null);
  assert.equal(transparent.GetBatchCount(), 1);
});

test("GetBatches accepts an already-resolved area list", () =>
{
  const mesh = new GeometrylessMesh();
  const effect = FixtureEffect({});
  const accumulator = new TriRenderBatchAccumulator();
  mesh.GetBatches(accumulator, [ area(effect), area(effect) ], null);
  assert.equal(accumulator.GetBatchCount(), 2);
});

test("a hidden mesh emits nothing", () =>
{
  const mesh = new GeometrylessMesh();
  mesh.display = false;
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area({}));

  const accumulator = new TriRenderBatchAccumulator();
  mesh.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_OPAQUE, null);
  assert.equal(accumulator.GetBatchCount(), 0);
});

// A geometry resource realized into ONE pooled buffer, the shape Carbon
// assumes: the index allocation starts 900 indices in, the vertex allocation
// 64 vertices in (2048 bytes / 32-byte stride).
function pooledGeometry({ reversedIndicesValid = true } = {})
{
  const lod = {
    primitiveCount: 30,
    allocationsValid: true,
    reversedIndicesValid,
    areas: [
      { firstIndex: 0,  primitiveCount: 10 },
      { firstIndex: 30, primitiveCount: 12 },
      { firstIndex: 66, primitiveCount: 8 }
    ],
    // Complete Tr2SuballocatedBufferAllocation stand-ins: buffer, stride,
    // offset and start index (offset / stride).
    indexAllocation: Allocation("ib", 2, 900),
    reversedIndexAllocation: Allocation("ib", 2, 5000),
    vertexAllocation: Allocation("vb", 32, 64),
    // The LOD's mesh, whose interned declaration the batch carries (Tr2MeshBase.cpp:371).
    mesh: { vertexDeclarationHandle: 7 }
  };

  return { lod, GetMeshLod__ScreenSize: () => lod, GetMeshVertexElements: () => null };
}

function Allocation(buffer, stride, startIndex)
{
  return { GetBuffer: () => buffer, GetStride: () => stride, GetOffset: () => startIndex * stride, GetStartIndex: () => startIndex };
}

test("CreateGeometryBatch fills Carbon's draw arguments from a realized LOD", () =>
{
  const mesh = new GeometrylessMesh();
  const geometry = pooledGeometry();
  const effect = FixtureEffect({ id: "fx" });

  // Areas 1..2: 12 + 8 = 20 primitives, starting at area 1's firstIndex.
  const batch = mesh.CreateGeometryBatch(
    geometry, area(effect, { index: 1, count: 2 }), null, false, geometry.lod);

  assert.equal(batch.indexCountPerInstance, 60, "20 primitives x 3");
  assert.equal(batch.instanceCount, 1);
  assert.equal(batch.startIndexLocation, 930, "allocation start 900 + firstIndex 30");
  assert.equal(batch.baseVertexLocation, 64, "vertex offset 2048 / stride 32");
  assert.equal(batch.startInstanceLocation, 0);
});

test("reversed draws read the reversed allocation and count back from the end", () =>
{
  const mesh = new GeometrylessMesh();
  const geometry = pooledGeometry();

  // Carbon: startIndex = reversedStart + lodPrimitiveCount*3 - firstIndex - primCount*3
  //                    = 5000 + 90 - 30 - 36 = 5024
  const batch = mesh.CreateGeometryBatch(
    geometry, area({ id: "fx" }, { index: 1, count: 1, reversed: true }), null, false, geometry.lod);

  assert.equal(batch.startIndexLocation, 5024);
  assert.equal(batch.indexCountPerInstance, 36);
  assert.equal(batch.geometrySource.reversed, true);
});

test("reverseWinding XORs the area's authored winding, it does not replace it", () =>
{
  const mesh = new GeometrylessMesh();
  const geometry = pooledGeometry();
  const forward = area({ id: "fx" }, { index: 0, count: 1 });
  const authoredReverse = area({ id: "fx" }, { index: 0, count: 1, reversed: true });

  assert.equal(
    mesh.CreateGeometryBatch(geometry, forward, null, true, geometry.lod).geometrySource.reversed,
    true, "forward area + reverseWinding = reversed");
  assert.equal(
    mesh.CreateGeometryBatch(geometry, authoredReverse, null, true, geometry.lod).geometrySource.reversed,
    false, "authored-reverse area + reverseWinding = forward again");
});

test("a reversed draw with no reversed indices gets no batch", () =>
{
  const mesh = new GeometrylessMesh();
  const geometry = pooledGeometry({ reversedIndicesValid: false });

  // Carbon: !indexRange.valid returns an invalid batch (Tr2MeshBase.cpp:363-366).
  const batch = mesh.CreateGeometryBatch(
    geometry, area({ id: "fx" }, { index: 0, count: 1, reversed: true }), null, false, geometry.lod);

  assert.equal(batch, null);
});

test("an area with no primitives gets no batch, so nothing draws zero indices", () =>
{
  const mesh = new GeometrylessMesh();
  const geometry = pooledGeometry();

  // Carbon: !primCount returns an invalid batch (Tr2MeshBase.cpp:356-361). A
  // hidden area such as area_min_hull is authored with index 999 on a model
  // with fewer areas; a count of 0 covers no areas.
  assert.equal(mesh.CreateGeometryBatch(geometry, area({ id: "fx" }, { index: 999, count: 1 }), null, false, geometry.lod), null, "an index past the LOD's areas");
  assert.equal(mesh.CreateGeometryBatch(geometry, area({ id: "fx" }, { index: 1, count: 0 }), null, false, geometry.lod), null, "a count of 0");

  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area({ id: "fx" }, { index: 999, count: 1 }));
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area({ id: "fx" }, { index: 1, count: 1 }));
  mesh.GetGeometryResource = () => geometry;
  const accumulator = new TriRenderBatchAccumulator();
  assert.equal(mesh.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_OPAQUE, null), true);
  assert.equal(accumulator.GetBatchCount(), 1, "only the area with primitives is committed");
});

test("without a LOD the area keeps its descriptor batch, resolved when it is realized", () =>
{
  const mesh = new GeometrylessMesh();
  const batch = mesh.CreateGeometryBatch(pooledGeometry(), area({ id: "fx" }, { index: 999, count: 1 }), null, false, null);

  assert.ok(batch.geometrySource, "the LOD is not selectable yet, so nothing is known to be empty");
  assert.equal(batch.indexCountPerInstance, 0);
});

test("an unrealized mesh keeps zero bases, which is correct for a non-pooling engine", () =>
{
  const mesh = new GeometrylessMesh();
  const lod = {
    primitiveCount: 10,
    areas: [ { firstIndex: 0, primitiveCount: 10 } ],
    indexAllocation: null,
    vertexAllocation: null,
    mesh: { vertexDeclarationHandle: 7 }
  };

  const batch = mesh.CreateGeometryBatch({ GetMeshLod__ScreenSize: () => lod, GetMeshVertexElements: () => null }, area({ id: "fx" }), null, false, lod);

  assert.equal(batch.indexCountPerInstance, 30, "geometry data alone completes the count");
  assert.equal(batch.startIndexLocation, 0);
  assert.equal(batch.baseVertexLocation, 0);
});

test("GetBatches resolves the LOD once from the caller's screen size", () =>
{
  const mesh = new GeometrylessMesh();
  mesh.meshIndex = 2;
  const effect = FixtureEffect({ id: "fx" });
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area(effect, { index: 0, count: 1 }));
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area(effect, { index: 1, count: 1 }));

  const requested = [];
  const geometry = pooledGeometry();
  mesh.GetGeometryResource = () => ({
    GetMeshLod__ScreenSize(meshIndex, screenSize)
    {
      requested.push([ meshIndex, screenSize ]);
      return geometry.lod;
    },
    GetMeshVertexElements: () => null
  });

  const accumulator = new TriRenderBatchAccumulator();
  mesh.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_OPAQUE, null, 128);

  assert.deepEqual(requested, [ [ 2, 128 ] ], "one lookup for the whole area list");
  assert.deepEqual(
    accumulator.GetBatches().map(batch => batch.indexCountPerInstance),
    [ 30, 36 ], "each area gets its own primitive count");
});

test("a mesh batch carries its LOD mesh's vertex-declaration handle, so binning can tell meshes apart (Tr2MeshBase.cpp:371)", () =>
{
  const mesh = new GeometrylessMesh();
  const effect = FixtureEffect({ id: "fx" });
  const lodFor = handle => ({ primitiveCount: 4, areas: [ { firstIndex: 0, primitiveCount: 4 } ], mesh: { vertexDeclarationHandle: handle } });
  const geometry = { GetMeshLod__ScreenSize: () => null };

  const first = mesh.CreateGeometryBatch(geometry, area(effect), null, false, lodFor(3));
  const other = mesh.CreateGeometryBatch(geometry, area(effect), null, false, lodFor(9));

  assert.equal(first.vertexDeclaration, 3);
  assert.equal(other.vertexDeclaration, 9, "another mesh's declaration is another handle");
});
