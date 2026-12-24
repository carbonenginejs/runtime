import assert from "node:assert/strict";
import { test } from "node:test";

import {
  Tr2RenderBatch,
  TriRenderBatchAreaBlock,
  CanBeBinned,
  CompareBatches,
  Tr2GdprBatchFullPartition,
  TriRenderBatchAccumulator,
  DefaultKeyGenerator,
  EffectKeyGenerator
} from "../../npm/dist/trinity/core/index.js";

import { RenderingMode } from "../../npm/dist/global/consts/graphics/index.js";
import { Topology } from "../../npm/dist/trinityal/consts/index.js";

// A synthetic material: SetMaterial derives the shader from GetShaderStateInterface.
function makeMaterial(shader, gdrCompatible = false)
{
  return {
    GetShaderStateInterface()
    {
      return shader;
    },
    CompatibleWithGdr()
    {
      return gdrCompatible;
    }
  };
}

// Build a committed-ready batch with an explicit shader + geometry identity.
function makeBatch({ shader, decl = 0, stream0 = null, indexBuffer = null, indexStride = 0, priority = 0, gdr = false })
{
  const batch = new Tr2RenderBatch();
  batch.SetMaterial(makeMaterial(shader, gdr));
  batch.vertexDeclaration = decl;
  batch.vertexStreams[0] = stream0;
  batch.indexBuffer = indexBuffer;
  batch.indexStride = indexStride;
  batch.priority = priority;
  batch.SetDrawIndexedInstanced(6, 1, 0, 0, 0);
  return batch;
}

test("a fresh batch is invalid; SetMaterial with a shader makes it valid", () =>
{
  const batch = new Tr2RenderBatch();
  assert.equal(batch.IsValid(), false);
  assert.equal(batch.renderingMode, RenderingMode.RM_ANY);
  assert.equal(batch.topology, Topology.TOP_TRIANGLES);
  assert.equal(batch.groupCount, 1);

  // Carbon: m_shader = material->GetShaderStateInterface() (TriRenderBatch.cpp:75-79).
  // A material with no resolved shader leaves the batch invalid; the material
  // never stands in as the shader.
  const effect = makeMaterial(null);
  batch.SetMaterial(effect);
  assert.equal(batch.IsValid(), false);
  assert.equal(batch.shader, null, "no shader-state interface means no shader");
  assert.equal(batch.material, effect);

  // A material that exposes a shader makes the batch valid, keyed on that shader.
  const shader = {};
  const shaded = makeMaterial(shader);
  batch.SetMaterial(shaded);
  assert.equal(batch.IsValid(), true);
  assert.equal(batch.shader, shader);
  assert.equal(batch.material, shaded);

  // Carbon dereferences the material (TriRenderBatch.cpp:75-79); a null one throws.
  const unset = new Tr2RenderBatch();
  assert.throws(() => unset.SetMaterial(null), TypeError);
});

test("SetPickingData supports the direct and (meshIndex, areaIndex) forms", () =>
{
  const batch = new Tr2RenderBatch();
  batch.SetPickingData(0x1234);
  assert.equal(batch.pickingData, 0x1234);

  batch.SetPickingData__MeshArea(5, 0xab);
  assert.equal(batch.pickingData, (5 << 8) | 0xab);
});

test("SetDrawIndexedInstanced / SetDrawInstanced store the draw arguments", () =>
{
  const batch = new Tr2RenderBatch();
  batch.SetDrawIndexedInstanced(12, 3, 4, 7, 1);
  assert.equal(batch.indexCountPerInstance, 12);
  assert.equal(batch.instanceCount, 3);
  assert.equal(batch.startIndexLocation, 4);
  assert.equal(batch.baseVertexLocation, 7);
  assert.equal(batch.startInstanceLocation, 1);

  const draw = new Tr2RenderBatch();
  draw.SetDrawInstanced(30, 2, 5, 0);
  assert.equal(draw.indexCountPerInstance, 30, "vertex count reuses indexCountPerInstance");
  assert.equal(draw.startIndexLocation, 5, "start vertex reuses startIndexLocation");
  assert.equal(draw.baseVertexLocation, 0, "baseVertexLocation is left untouched");
});

test("CanBeBinned matches on shader/decl/indexStride/streams/mode, ignores priority", () =>
{
  const shader = {};
  const stream = {};
  const a = makeBatch({ shader, decl: 1, stream0: stream, indexStride: 2, priority: 0 });
  const b = makeBatch({ shader, decl: 1, stream0: stream, indexStride: 2, priority: 9 });
  assert.equal(CanBeBinned(a, b), true, "priority difference does not block binning");

  const c = makeBatch({ shader: {}, decl: 1, stream0: stream, indexStride: 2 });
  assert.equal(CanBeBinned(a, c), false, "different shader blocks binning");
});

test("accumulator drops invalid batches and routes non-GDPR to the plain vector", () =>
{
  const accumulator = new TriRenderBatchAccumulator(EffectKeyGenerator);

  accumulator.Commit(new Tr2RenderBatch()); // invalid -> dropped
  assert.equal(accumulator.GetBatchCount(), 0);

  // GDR-incompatible material -> plain vector even under the effect key generator.
  accumulator.Commit(makeBatch({ shader: {}, indexBuffer: {}, gdr: false }));
  assert.equal(accumulator.GetBatches().length, 1);
  assert.equal(accumulator.GetGdprBatches().length, 0);
});

test("Commit stores a copy that takes the accumulator mode, leaving the batch as it was", () =>
{
  const accumulator = new TriRenderBatchAccumulator(EffectKeyGenerator);
  accumulator.SetRenderingMode(RenderingMode.RM_OPAQUE);

  const batch = makeBatch({ shader: {} });
  batch.SetRenderingMode(RenderingMode.RM_ALPHA);
  accumulator.Commit(batch);
  assert.equal(accumulator.GetBatches()[0].renderingMode, RenderingMode.RM_OPAQUE);
  assert.notEqual(accumulator.GetBatches()[0], batch);
  assert.equal(batch.renderingMode, RenderingMode.RM_ALPHA);
});

test("GDPR-eligible batches route to the GDPR vector", () =>
{
  const accumulator = new TriRenderBatchAccumulator(EffectKeyGenerator);
  // GDR-compatible material + indexed + triangle topology + ALLOW_GDPR gen.
  accumulator.Commit(makeBatch({ shader: {}, indexBuffer: {}, gdr: true }));
  assert.equal(accumulator.GetGdprBatches().length, 1);
  assert.equal(accumulator.GetBatches().length, 0);
});

test("Finalize sorts by effect and stamps groupCount per bin-run", () =>
{
  const accumulator = new TriRenderBatchAccumulator(EffectKeyGenerator);
  // Batches order shaders and streams by the _orderId they take at construction.
  const shaderA = { id: "A", _orderId: 1 };
  const shaderB = { id: "B", _orderId: 2 };
  const stream = { _orderId: 3 };

  // Interleave two shaders; three A-batches (bin-compatible) and two B-batches.
  accumulator.Commit(makeBatch({ shader: shaderA, decl: 1, stream0: stream, indexStride: 2 }));
  accumulator.Commit(makeBatch({ shader: shaderB, decl: 1, stream0: stream, indexStride: 2 }));
  accumulator.Commit(makeBatch({ shader: shaderA, decl: 1, stream0: stream, indexStride: 2 }));
  accumulator.Commit(makeBatch({ shader: shaderB, decl: 1, stream0: stream, indexStride: 2 }));
  accumulator.Commit(makeBatch({ shader: shaderA, decl: 1, stream0: stream, indexStride: 2 }));

  accumulator.Finalize();

  const batches = accumulator.GetBatches();
  assert.equal(batches.length, 5);
  // After sorting, the two shaders form two contiguous runs.
  const runStarts = batches.filter((b, i) => i === 0 || batches[i - 1].shader !== b.shader);
  assert.equal(runStarts.length, 2, "two effect runs");
  const total = runStarts.reduce((sum, b) => sum + b.groupCount, 0);
  assert.equal(total, 5, "group counts on run leaders cover every batch");
  assert.ok(runStarts.some((b) => b.groupCount === 3), "the three-batch run is counted");
  assert.ok(runStarts.some((b) => b.groupCount === 2), "the two-batch run is counted");
  assert.equal(accumulator.IsChainedByEffect(), true);
});

test("the zero-argument accumulator uses Carbon's default policy and preserves order", () =>
{
  const accumulator = new TriRenderBatchAccumulator();
  assert.equal(accumulator.keyGenerator, DefaultKeyGenerator);
  const first = makeBatch({ shader: { id: "z" }, indexBuffer: {}, gdr: true });
  const second = makeBatch({ shader: { id: "a" }, indexBuffer: {}, gdr: true });
  accumulator.Commit(first);
  accumulator.Commit(second);
  accumulator.Finalize();

  // No GDPR routing (ALLOW_GDPR false) and no sort: insertion order is kept.
  assert.equal(accumulator.GetGdprBatches().length, 0);
  assert.deepEqual(accumulator.GetBatches(), [ first, second ]);
  assert.equal(accumulator.IsChainedByEffect(), false);
});

test("TransferFrom folds a source accumulator in and clears it", () =>
{
  const dest = new TriRenderBatchAccumulator(EffectKeyGenerator);
  const source = new TriRenderBatchAccumulator(EffectKeyGenerator);
  source.Commit(makeBatch({ shader: {}, indexBuffer: {}, gdr: true }));
  source.Commit(makeBatch({ shader: {} }));
  assert.equal(source.GetBatchCount(), 2);

  dest.TransferFrom(source);
  assert.equal(dest.GetBatchCount(), 2);
  assert.equal(source.GetBatchCount(), 0, "source is cleared after transfer");
});

test("CompareBatches orders by priority first", () =>
{
  const low = makeBatch({ shader: {}, priority: 1 });
  const high = makeBatch({ shader: {}, priority: 5 });
  assert.ok(CompareBatches(low, high) < 0);
  assert.ok(CompareBatches(high, low) > 0);
});

test("TriRenderBatchAreaBlock.Optimize coalesces contiguous ranges", () =>
{
  const blocks = [
    new TriRenderBatchAreaBlock(0, 3),
    new TriRenderBatchAreaBlock(3, 2),
    new TriRenderBatchAreaBlock(10, 1)
  ];
  TriRenderBatchAreaBlock.Optimize(blocks);
  assert.equal(blocks.length, 2);
  assert.deepEqual([ blocks[0].startIndex, blocks[0].count ], [ 0, 5 ]);
  assert.deepEqual([ blocks[1].startIndex, blocks[1].count ], [ 10, 1 ]);
});
