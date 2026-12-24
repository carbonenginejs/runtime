import assert from "node:assert/strict";
import test from "node:test";
import { Tr2SuballocatedBuffer, SHARED_BUFFER_BLOCK_SIZE } from "../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBuffer.js";
import { CreateLodAllocations, SharedGeometryBuffer } from "../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";
import { Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { Tr2BufferAL } from "../../npm/dist/trinityal/index.js";
import { StubContext } from "../support/stubContext.js";

test("oversized reservations include stride padding, grow the buffer by Expand and reuse freed storage", () =>
{
  const context = new StubContext(), pool = new Tr2SuballocatedBuffer("oversized", Tr2GpuUsage.VERTEX_BUFFER, 64, 256);
  try
  {
    const first = pool.Allocate(12, 10, new Uint8Array(120), context);
    assert.ok(first);
    assert.equal(first.GetBuffer().GetSize(), 192, "120 bytes plus native padding take two Expands from one block");
    assert.equal(first.GetOffset() % 12, 0);
    const second = pool.Allocate(4, 16, null, context);
    assert.equal(second.GetBuffer(), first.GetBuffer(), "one buffer, grown in its handle");
    assert.equal(second.GetBuffer().GetSize(), 256);
    assert.equal(pool.Allocate(4, 16, null, context), null, "the pool stops at its maximum");
    pool.Free(first);
    const reused = pool.Allocate(12, 10, null, context);
    assert.equal(reused.GetOffset(), 0, "the freed range is reused");
    assert.equal(pool._buffers.length, 1);
  }
  finally { pool.ReleaseResources(); context.Destruct(); }
});

test("Chjita-sized mesh realizes once and reuses its allocation across render passes", () =>
{
  const context = new StubContext(), geometry = new TriGeometryRes();
  const count = 639825, stride = 60;
  const uploads = [], update = Tr2BufferAL.prototype.UpdateBuffer;
  Tr2BufferAL.prototype.UpdateBuffer = function (offset, size, data, ...rest)
  {
    if (size === 38389500)
    {
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      uploads.push({offset,size,first:view.getFloat32(48,true),last:view.getFloat32(size-4,true)});
    }
    return update.call(this, offset, size, data, ...rest);
  };
  const position = new Array(count * 3).fill(0);
  position[0] = 7;
  position[position.length - 1] = 19;
  geometry.ReadCMFFile({ meshes: [{
    decl: [{usage:"Position",usageIndex:0,type:"Float32",elementCount:3,offset:48}],
    vertex: {position}, indices:[{faces:[0,1,2]}], areas:[{firstElement:0,elementCount:1}]
  }] });
  geometry._SetGood(true);
  const lod = geometry.GetMeshLod__LodIndex(0,0);
  try
  {
    assert.equal(CreateLodAllocations(geometry,0,lod,context), true);
    const allocation = lod.vertexAllocation;
    assert.equal(allocation.GetStride(), stride);
    assert.equal(allocation.GetSize(), 38389500);
    assert.equal(allocation.GetBuffer().GetSize(), SHARED_BUFFER_BLOCK_SIZE * 2);
    const before = SharedGeometryBuffer(context)._allocations.length;
    const getPayload = geometry.GetPayload;
    geometry.GetPayload = () => { throw new Error("already-realized LOD must not repack"); };
    for (let pass = 0; pass < 12; pass++) assert.equal(CreateLodAllocations(geometry,0,lod,context), true);
    geometry.GetPayload = getPayload;
    assert.equal(lod.vertexAllocation, allocation);
    assert.equal(SharedGeometryBuffer(context)._allocations.length, before);
    assert.deepEqual(uploads, [{offset:allocation.GetOffset(),size:38389500,first:7,last:19}]);
  }
  finally { Tr2BufferAL.prototype.UpdateBuffer = update; SharedGeometryBuffer(context).ReleaseResources(); context.Destruct(); }
});
