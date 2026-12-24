// Grouped submission: an accumulator sorted by effect draws each run of
// binnable batches as one group (Tr2RenderContext.cpp:460-535, 537-602,
// 771-803). A group binds its leader's states and geometry once and each
// pass's state once per pass; every batch then draws in every pass.

import assert from "node:assert/strict";
import test from "node:test";

import { Tr2RenderBatch, Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { CreateLodAllocations, SharedGeometryBuffer } from "../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js";
import { Topology } from "../../npm/dist/trinityal/consts/index.js";
import { RenderingMode } from "../../npm/dist/global/consts/graphics/index.js";
import { StubContext } from "../support/stubContext.js";
import { RealizableGeometry } from "../support/realizableGeometry.js";

/** A shader stand-in answering only what the walks ask of it. */
function shaderStub(passCount = 1, techniqueIndex = 0)
{
  const applied = [];

  return {
    applied,
    GetTechniqueIndex: () => techniqueIndex,
    GetPassCount: () => passCount,
    GetShaderTypeMask: () => 0b11,
    ApplyAllStateForPass: (technique, passIndex) => applied.push(`${technique}:${passIndex}`)
  };
}

/** A material stand-in that logs each pass it applies, under its name, to a shared log. */
function materialStub(name, log)
{
  return {
    GetEffectPathName: () => `res:/fx/${name}.fx`,
    ApplyMaterialDataForPass: (technique, pass) => log.push(`${name}:${pass}`)
  };
}

function batchOf({ shader, material, indexed = true, renderingMode = RenderingMode.RM_ANY })
{
  const batch = new Tr2RenderBatch();

  batch.shader = shader;
  batch.material = material;
  batch.renderingMode = renderingMode;
  batch.topology = Topology.TOP_TRIANGLES;
  batch.vertexStreams = [ { id: "stream0", Equals: other => other !== null && other.id === "stream0", Assign() {} }, null ];
  batch.stride = [ 32, 0 ];
  batch.indexBuffer = indexed ? { id: "indices", Equals: other => other !== null && other.id === "indices" } : null;
  batch.indexStride = 2;
  batch.indexCountPerInstance = 36;
  batch.instanceCount = 1;

  return batch;
}

/**
 * Batches in runs, as Finalize leaves them: each run's leader carries the run's length.
 *
 * @param {Array<Array<Tr2RenderBatch>>} runs The groups, in order.
 * @returns {Array<Tr2RenderBatch>} The finalized vector.
 */
function grouped(runs)
{
  const list = [];
  for (const run of runs)
  {
    run[0].groupCount = run.length;
    list.push(...run);
  }
  return list;
}

const chained = batches => ({ IsChainedByEffect: () => true, GetBatches: () => batches, GetGdprBatches: () => [] });
const unchained = batches => ({ IsChainedByEffect: () => false, GetBatches: () => batches, GetGdprBatches: () => [] });

/** Counts the context's draw calls by kind. */
function recordDraws(context)
{
  const draws = { indexed: 0, instanced: 0 };
  context.DrawIndexedInstanced = () => { draws.indexed += 1; return 0; };
  context.DrawInstanced = () => { draws.instanced += 1; return 0; };
  return draws;
}

test("two two-pass groups apply each pass's state once per group and draw every batch in every pass", () =>
{
  const context = new Tr2RenderContext();
  const draws = recordDraws(context);
  const log = [];
  const shaderA = shaderStub(2), shaderB = shaderStub(2);
  const list = grouped([
    [ "a0", "a1", "a2" ].map(name => batchOf({ shader: shaderA, material: materialStub(name, log) })),
    [ "b0", "b1" ].map(name => batchOf({ shader: shaderB, material: materialStub(name, log) }))
  ]);

  context.RenderBatches(chained(list), "Main");

  // State groups x passes: each group applies each pass's state once (cpp:507).
  assert.deepEqual(shaderA.applied, [ "0:0", "0:1" ]);
  assert.deepEqual(shaderB.applied, [ "0:0", "0:1" ]);
  // Batches x passes: pass by pass across the group (cpp:503-531).
  assert.equal(draws.indexed, 10);
  assert.deepEqual(log, [ "a0:0", "a1:0", "a2:0", "a0:1", "a1:1", "a2:1", "b0:0", "b1:0", "b0:1", "b1:1" ]);
});

test("a group applies its leader's rendering mode once, and RM_ANY applies none", () =>
{
  const context = new Tr2RenderContext();
  recordDraws(context);
  const modes = [];
  const esm = context._esm, apply = esm.ApplyStandardStates.bind(esm);
  esm.ApplyStandardStates = mode => { modes.push(mode); return apply(mode); };
  const shader = shaderStub();
  const log = [];

  context.RenderBatches(chained(grouped([ [ batchOf({ shader, material: materialStub("any", log) }), batchOf({ shader, material: materialStub("any", log) }) ] ])), "Main");
  assert.deepEqual(modes, [], "RM_ANY means whatever is already set (cpp:465-468)");

  const opaque = RenderingMode.RM_OPAQUE;
  context.RenderBatches(chained(grouped([ [ batchOf({ shader, material: materialStub("o", log), renderingMode: opaque }), batchOf({ shader, material: materialStub("o", log), renderingMode: opaque }) ] ])), "Main");
  assert.deepEqual(modes, [ opaque ], "once for the group, from its leader");
});

test("a group whose leader's shader lacks the technique draws nothing; the next group still draws", () =>
{
  const context = new Tr2RenderContext();
  const draws = recordDraws(context);
  const log = [];
  const missing = shaderStub(1, -1), present = shaderStub(1);
  const list = grouped([
    [ batchOf({ shader: missing, material: materialStub("m0", log) }), batchOf({ shader: missing, material: materialStub("m1", log) }) ],
    [ batchOf({ shader: present, material: materialStub("p0", log) }) ]
  ]);

  context.RenderBatches(chained(list), "Main");

  assert.equal(draws.indexed, 1);
  assert.deepEqual(log, [ "p0:0" ]);
});

test("a group with a non-indexed leader draws every batch non-indexed", () =>
{
  const context = new Tr2RenderContext();
  const draws = recordDraws(context);
  const log = [];
  const shader = shaderStub();
  const list = grouped([ [ batchOf({ shader, material: materialStub("n0", log), indexed: false }), batchOf({ shader, material: materialStub("n1", log), indexed: false }) ] ]);

  context.RenderBatches(chained(list), "Main");

  assert.deepEqual(draws, { indexed: 0, instanced: 2 });
});

test("an unchained accumulator walks in order, applying the pass state per batch", () =>
{
  const context = new Tr2RenderContext();
  const draws = recordDraws(context);
  const log = [];
  const shader = shaderStub(2);
  const list = [ batchOf({ shader, material: materialStub("u0", log) }), batchOf({ shader, material: materialStub("u1", log) }) ];

  context.RenderBatches(unchained(list), "Main");

  assert.deepEqual(shader.applied, [ "0:0", "0:1", "0:0", "0:1" ], "batch by batch (cpp:357-430)");
  assert.deepEqual(log, [ "u0:0", "u0:1", "u1:0", "u1:1" ]);
  assert.equal(draws.indexed, 4);
});

test("past the device's buffer size, a LOD's allocations all land in the second buffer", () =>
{
  // A buffer capped at 128 bytes: the LOD's vertices and indices fit after the
  // filler, its reversed indices do not, so the LOD moves whole to a new buffer
  // and its batches never bind indices from another buffer than their vertices.
  const context = StubContext();
  context.GetRenderContextAL().GetCaps().GetMaxBufferSize = () => 128;
  const pool = SharedGeometryBuffer(context);
  pool._blockSize = 64;
  pool._maxSize = 256;
  try
  {
    const filler = pool.Allocate(4, 16, null, context);
    const geometry = RealizableGeometry({ areaCount: 2 });
    const lod = geometry.GetMeshLod__LodIndex(0, 0);

    assert.equal(CreateLodAllocations(geometry, 0, lod, context), true);
    assert.equal(pool._buffers.length, 2);
    assert.equal(filler.GetBuffer(), pool._buffers[0]);
    assert.equal(lod.vertexAllocation.GetBuffer(), pool._buffers[1]);
    assert.equal(lod.indexAllocation.GetBuffer(), pool._buffers[1]);
    assert.equal(lod.reversedIndexAllocation.GetBuffer(), pool._buffers[1]);
    assert.equal(pool._allocations.length, 4, "the first attempt's allocations were freed");
  }
  finally
  {
    pool.ReleaseResources();
    context.Destruct();
  }
});
