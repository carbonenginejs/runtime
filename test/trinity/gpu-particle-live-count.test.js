import test from "node:test";
import assert from "node:assert/strict";
import { Tr2GpuParticleSystem } from "../../npm/dist/trinity/index.js";
import { ALResult } from "../../npm/dist/trinityal/index.js";

/** A draw-arguments buffer whose map answers the given result and vertex count, recording the unmap. */
function drawParameters(result, vertexCount)
{
  const calls = [];
  const data = new Uint8Array(16);
  new DataView(data.buffer).setUint32(0, vertexCount, true);
  const buffer = {
    MapForReading(renderContext) { calls.push([ "map", renderContext ]); return { result, data: result === ALResult.S_OK ? data : null }; },
    UnmapForReading(renderContext) { calls.push([ "unmap", renderContext ]); }
  };
  return { calls, holder: { GetGpuBuffer: () => buffer } };
}

test("UpdateLiveCount stores the mapped vertex count divided by six and unmaps", () =>
{
  const system = new Tr2GpuParticleSystem();
  const { calls, holder } = drawParameters(ALResult.S_OK, 61);
  const context = {};
  system._drawParameters = holder;
  system.updateVisibleCount = true;

  system.UpdateLiveCount(context);

  assert.equal(system.visibleCount, 10);
  assert.deepEqual(calls, [ [ "map", context ], [ "unmap", context ] ]);
});

test("UpdateLiveCount keeps the count when the map fails, and reads nothing with the flag off", () =>
{
  const system = new Tr2GpuParticleSystem();
  const failed = drawParameters(ALResult.E_FAIL, 60);
  system._drawParameters = failed.holder;
  system.visibleCount = 3;
  system.updateVisibleCount = true;

  system.UpdateLiveCount({});
  assert.equal(system.visibleCount, 3);
  assert.deepEqual(failed.calls.map(call => call[0]), [ "map" ]);

  const off = drawParameters(ALResult.S_OK, 60);
  system._drawParameters = off.holder;
  system.updateVisibleCount = false;
  system.UpdateLiveCount({});
  assert.equal(system.visibleCount, 3);
  assert.deepEqual(off.calls, []);
});
