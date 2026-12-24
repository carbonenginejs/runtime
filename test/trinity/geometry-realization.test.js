import assert from "node:assert/strict";
import test from "node:test";

import { Tr2RenderBatch, Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { Tr2SuballocatedBuffer } from "../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBuffer.js";
import { Tr2SuballocatedBufferAllocation } from "../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBufferAllocation.js";
import { CreateLodAllocations, RealizeBatchGeometry, SharedGeometryBuffer } from "../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";
import { TriGrannyRes } from "../../npm/dist/trinity/resources/index.js";
import { CjsGr2Format } from "../../npm/dist/resource/formats/gr2/index.js";
import { Tr2BufferAL, Tr2BufferALStub } from "../../npm/dist/trinityal/index.js";
import { Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { ALResult } from "../../npm/dist/trinityal/index.js";

// Carbon puts a LOD's vertices and indices into one shared suballocated buffer
// at load (TriGeometryRes.cpp:2019-2140) and the batch carries the buffer plus
// a stride, the allocation's offset riding the draw arguments
// (Tr2MeshBase.cpp:372-392). Ours does it at the first submit through the
// submitting context. These pin the allocator and that hand-off.

const HULL_DECL = [
  { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 },
  { usage: "TexCoord", usageIndex: 0, type: "Float32", elementCount: 2, offset: 12 }
];

/** Four vertices, two triangles, one area covering both. */
function meshPayload()
{
  return {
    meshes: [ {
      decl: HULL_DECL,
      vertex: {
        position: [ 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0 ],
        texcoord0: [ 0, 0, 1, 0, 1, 1, 0, 1 ]
      },
      indices: [ { faces: [ 0, 1, 2, 0, 2, 3 ] } ],
      areas: [ { firstElement: 0, elementCount: 2 } ]
    } ]
  };
}

function context()
{
  const renderContext = new Tr2RenderContext();

  renderContext.GetRenderContextAL().CreateDevice();

  return renderContext;
}

test("the suballocated buffer hands out element-aligned regions of one block, and adds a block when full", () =>
{
  const renderContext = context();
  const buffer = new Tr2SuballocatedBuffer("test", Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER, 256, 1024);

  const first = buffer.Allocate(20, 4, new Uint8Array(80), renderContext);

  assert.ok(first.IsValid());
  assert.ok(first.GetBuffer().constructor === Tr2BufferAL && first.GetBuffer().TrinityALImpl_GetObject().constructor === Tr2BufferALStub, "the context's kind of buffer");
  assert.deepEqual([ first.GetOffset(), first.GetSize(), first.GetStride(), first.GetStartIndex() ], [ 0, 80, 20, 0 ]);

  // Carbon's non-power-of-two alignment reserves 80 + 19 bytes for stride 20.
  // The stride-2 write starts at byte 100, aligned to four. Carbon asserts
  // offset % stride == 0, so GetStartIndex is exact.
  const second = buffer.Allocate(2, 6, new Uint8Array(12), renderContext);

  assert.equal(second.GetBuffer(), first.GetBuffer(), "same block");
  assert.deepEqual([ second.GetOffset(), second.GetStartIndex() ], [ 100, 50 ]);

  // Stride 12 must land on a multiple of 12 AND of 4: 120.
  const third = buffer.Allocate(12, 2, new Uint8Array(24), renderContext);

  assert.deepEqual([ third.GetOffset(), third.GetStartIndex() ], [ 120, 10 ]);

  // 200 bytes do not fit after the padded reservations: a second block,
  // offset zero again - Carbon would Expand and copy; we add a block.
  const fourth = buffer.Allocate(4, 50, new Uint8Array(200), renderContext);

  assert.notEqual(fourth.GetBuffer(), first.GetBuffer());
  assert.equal(fourth.GetOffset(), 0);
  assert.equal(buffer.GetBlocks().length, 2);

  const oversized = buffer.Allocate(4, 100, new Uint8Array(400), renderContext);
  assert.ok(oversized, "a reservation may span more than one growth step");
  assert.equal(oversized.GetBuffer().GetSize(), 512);
  assert.equal(buffer.Allocate(4, 100, null, renderContext), null, "total physical capacity remains bounded");
  assert.equal(buffer.Allocate(0, 1, null, renderContext), null);

  buffer.ReleaseResources();
  assert.equal(first.IsValid(), false);
  assert.equal(buffer.GetBlocks().length, 0);
});

test("an allocation with no stride starts at element 0, where Carbon divides by zero (Tr2SuballocatedBuffer.cpp:214; fixes Carbon known defect CE-415)", () =>
{
  assert.equal(new Tr2SuballocatedBufferAllocation().GetStartIndex(), 0);
});

test("an allocation's whole update writes its own size at its offset, whatever the data holds (Tr2SuballocatedBuffer.cpp:222-231)", () =>
{
  const calls = [];
  const allocation = new Tr2SuballocatedBufferAllocation();
  allocation._buffer = { UpdateBuffer: (offset, size) => { calls.push([ offset, size ]); return ALResult.S_OK; } };
  allocation._offset = 16;
  allocation._size = 8;

  // Whole form: UpdateBuffer( GetOffset(), GetSize(), data ) (:224).
  allocation.Update(new Uint8Array(32), null);
  // Partial form: UpdateBuffer( GetOffset() + offset, size, data ) (:230).
  allocation.Update(new Uint8Array(32), null, 4, 2);
  assert.deepEqual(calls, [ [ 16, 8 ], [ 20, 2 ] ]);
});

test("a LOD's allocations are made once, with a reversed index copy, and the batch gets buffers and offsets", () =>
{
  const renderContext = context();
  const geometry = new TriGeometryRes();

  geometry.ReadCMFFile(meshPayload());
  geometry._SetGood(true);

  const lod = geometry.GetMeshLod__LodIndex(0, 0);

  assert.ok(lod, "a single-LOD mesh is its own LOD");
  assert.equal(lod.allocationsValid, false);

  // The shared buffer is per backend; a first allocation sits at offset zero,
  // so the start indices are zero - which is why the batch's arguments would
  // have been right by accident. A second mesh exposes the offsets.
  const filler = SharedGeometryBuffer(renderContext).Allocate(20, 10, new Uint8Array(200), renderContext);

  assert.equal(filler.GetOffset(), 0);

  assert.equal(CreateLodAllocations(geometry, 0, lod, renderContext), true);
  assert.equal(lod.allocationsValid, true);
  assert.equal(lod.vertexAllocation.GetStride(), 20, "position + texcoord, already a multiple of four");
  assert.equal(lod.vertexAllocation.GetOffset(), 220);
  assert.equal(lod.vertexAllocation.GetStartIndex(), 11);
  assert.equal(lod.indexAllocation.GetStride(), 2);
  assert.equal(lod.indexAllocation.GetSize(), 12);
  assert.equal(lod.reversedIndicesValid, true);
  assert.equal(lod.reversedIndexAllocation.GetStartIndex(), lod.indexAllocation.GetStartIndex() + 6);

  // TriGeometryRes.cpp:2143-2146: the vertices, the indices and their reversed copy.
  const memoryUse = lod.vertexAllocation.GetSize() + 2 * lod.indexAllocation.GetSize();

  assert.equal(geometry.GetMemoryUsage(), memoryUse);

  const before = lod.vertexAllocation;

  assert.equal(CreateLodAllocations(geometry, 0, lod, renderContext), true);
  assert.equal(lod.vertexAllocation, before, "made once");
  assert.equal(geometry.GetMemoryUsage(), memoryUse, "counted once");

  // The batch: descriptor in, buffers and draw arguments out.
  const batch = new Tr2RenderBatch();

  batch.SetGeometrySource(geometry, 0, 0, 1, false, lod);
  assert.equal(RealizeBatchGeometry(batch, renderContext), true);
  assert.equal(batch.vertexStreams[0], lod.vertexAllocation.GetBuffer());
  assert.equal(batch.stride[0], 20);
  assert.equal(batch.indexBuffer, lod.indexAllocation.GetBuffer());
  assert.equal(batch.indexStride, 2);
  assert.equal(batch.indexCountPerInstance, 6);
  assert.equal(batch.baseVertexLocation, 11, "the vertex allocation's start index");
  assert.equal(batch.startIndexLocation, lod.indexAllocation.GetStartIndex());

  // Reversed winding reads the reversed copy, Carbon's arithmetic
  // (Tr2MeshBase.cpp:376-385).
  const reversed = new Tr2RenderBatch();

  reversed.SetGeometrySource(geometry, 0, 0, 1, true, lod);
  RealizeBatchGeometry(reversed, renderContext);
  assert.equal(reversed.startIndexLocation, lod.reversedIndexAllocation.GetStartIndex() + 6 - 0 - 6);

  // The buffer grows by blocks, so the reversed indices can be in another one; the draw binds that one
  // (GetAreaIndexRange, TriGeometryRes.cpp:202-219).
  const otherBlock = new Tr2SuballocatedBuffer("other", Tr2GpuUsage.INDEX_BUFFER, 256, 1024);
  lod.reversedIndexAllocation = otherBlock.Allocate(2, 6, new Uint8Array(12), renderContext);
  const mirrored = new Tr2RenderBatch();
  mirrored.SetGeometrySource(geometry, 0, 0, 1, true, lod);
  RealizeBatchGeometry(mirrored, renderContext);
  assert.equal(mirrored.indexBuffer, lod.reversedIndexAllocation.GetBuffer());
  assert.notEqual(mirrored.indexBuffer, lod.indexAllocation.GetBuffer());
});

test("SubmitGeometry realizes a descriptor batch through the submitting context and draws it", () =>
{
  const renderContext = context();
  const al = renderContext.GetRenderContextAL();
  const geometry = new TriGeometryRes();

  geometry.ReadCMFFile(meshPayload());
  geometry._SetGood(true);

  const batch = new Tr2RenderBatch();

  batch.SetGeometrySource(geometry, 0, 0, 1, false, geometry.GetMeshLod__LodIndex(0, 0));
  batch.topology = 4;

  al.BeginScene();
  assert.equal(renderContext.SubmitGeometry(batch), true);
  assert.ok(batch.vertexStreams[0].constructor === Tr2BufferAL && batch.vertexStreams[0].TrinityALImpl_GetObject().constructor === Tr2BufferALStub, "the descriptor became the shared buffer at submit");
  assert.equal(batch.indexCountPerInstance, 6);

  // A second submit finds the buffers already there.
  assert.equal(renderContext.SubmitGeometry(batch), true);
});

test("a descriptor batch whose LOD cannot be realized yet is not drawn", () =>
{
  // Carbon's CreateGeometryBatch returns an invalid batch while
  // `!lod->m_allocationsValid` (Tr2MeshBase.cpp:345-347). Falling through to
  // a non-indexed draw on the previous batch's streams made WebGPU refuse the
  // pipeline and drop the whole frame.
  const renderContext = context();
  const al = renderContext.GetRenderContextAL();
  const geometry = new TriGeometryRes();
  const batch = new Tr2RenderBatch();
  let draws = 0;

  batch.SetGeometrySource(geometry, 0, 0, 1, false, null);
  batch.topology = 4;
  renderContext.DrawInstanced = () => { draws += 1; return ALResult.S_OK; };
  renderContext.DrawIndexedInstanced = () => { draws += 1; return ALResult.S_OK; };

  al.BeginScene();
  assert.equal(renderContext.SubmitGeometry(batch), false);
  assert.equal(draws, 0);
});

test("a descriptor batch whose area has no primitives is not realized or drawn", () =>
{
  // Carbon's CreateGeometryBatch returns an invalid batch on !primCount
  // (Tr2MeshBase.cpp:356-361): a hidden area authored with index 999 on a
  // one-area model never reaches a submit. It used to draw zero indices.
  const renderContext = context();
  const al = renderContext.GetRenderContextAL();
  const geometry = new TriGeometryRes();
  let draws = 0;

  geometry.ReadCMFFile(meshPayload());
  geometry._SetGood(true);
  renderContext.DrawInstanced = () => { draws += 1; return ALResult.S_OK; };
  renderContext.DrawIndexedInstanced = () => { draws += 1; return ALResult.S_OK; };
  al.BeginScene();

  for (const [ index, count ] of [ [ 999, 1 ], [ 0, 0 ] ])
  {
    const batch = new Tr2RenderBatch();

    batch.SetGeometrySource(geometry, 0, index, count, false, geometry.GetMeshLod__LodIndex(0, 0));
    batch.topology = 4;
    assert.equal(RealizeBatchGeometry(batch, renderContext), false, `index ${index}, count ${count}`);
    assert.equal(batch.vertexStreams[0] ?? null, null, "no streams, so a resubmit asks again");
    assert.equal(renderContext.SubmitGeometry(batch), false);
  }
  assert.equal(draws, 0);
});

test("geometry a TriGrannyRes prepares reads as CMF, so its LODs allocate (PrepareFromGrannyRes)", async () =>
{
  // TriGrannyRes holds the shared GR2 projection; CreateGeometryRes converts it to CMF data, so the
  // geometry must take the CMF device branch. With IsUsingCMF false it took the Granny branch, found no
  // granny file info, and every draw and archetype-morph allocation failed.
  const bytes = CjsGr2Format.writeShared({
    meshes: [ { name: "quad", vertex: { position: [ 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0 ] },
      indices: [ { name: "hull", bytesPerIndex: 2, faces: [ 0, 1, 2, 0, 2, 3 ] } ], boneBindings: [], morphTargets: [] } ],
    skeletons: [], animations: []
  });
  const granny = new TriGrannyRes();
  granny._grannyFile = await new CjsGr2Format().ReadDataAsync(bytes);
  const geometry = granny.CreateGeometryRes();
  assert.equal(geometry.IsUsingCMF(), true);
  const lod = geometry.GetMeshLod__LodIndex(0, 0);
  assert.equal(CreateLodAllocations(geometry, 0, lod, context()), true);
  assert.equal(lod.allocationsValid, true);
});
