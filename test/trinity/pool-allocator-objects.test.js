// The accumulator's objects come from its pool, as Carbon's Allocate<T> places them in it (TriPoolAllocator.h:26-36,
// TriRenderBatch.h:247-251): a lease starts at the constructor's state, and Clear frees the frame's leases for the next.
import assert from "node:assert/strict";
import test from "node:test";
import { TriPoolAllocator, TriRenderBatchAccumulator } from "../../npm/dist/trinity/index.js";
import { Tr2PerObjectDataSkinned } from "../../npm/dist/character/trinity/trinityCore/Tr2PerObjectDataSkinned.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";

test("a cleared pool leases the same objects again, each at its constructor's state", () =>
{
  const pool = new TriPoolAllocator().RegisterCatalog();
  const accumulator = new TriRenderBatchAccumulator().SetTriPoolAllocator(pool);

  const first = Tr2PerObjectDataSkinned.alloc(accumulator, "Tr2InteriorPerObjectPSData");
  const second = Tr2PerObjectDataSkinned.alloc(accumulator, "Tr2InteriorPerObjectPSData");
  assert.notEqual(first, second, "two leases in one frame are two objects");

  first.SetSkinningMatrices(2, new Float32Array(24));
  first.SetWorldMatrix(mat4.fromTranslation(mat4.create(), [ 1, 2, 3 ]));
  first.SetWorldPosition([ 4, 5, 6, 1 ]);
  first.userData = 7;
  first.pickingPointer = 9n;

  pool.Clear();
  const again = Tr2PerObjectDataSkinned.alloc(accumulator, "Tr2InteriorPerObjectPSData");
  const fresh = new Tr2PerObjectDataSkinned();

  assert.equal(again, first, "the frame after Clear takes the first object back");
  assert.equal(again.GetSkinningMatrices(), null);
  assert.equal(again._jointCount, 0);
  assert.deepEqual(Array.from(again._worldMat), Array.from(fresh._worldMat));
  assert.deepEqual(Array.from(again._mirrorMatrix), Array.from(fresh._mirrorMatrix));
  assert.deepEqual(Array.from(again._worldPos), Array.from(fresh._worldPos));
  assert.equal(again.userData, 0);
  assert.equal(again.pickingPointer, 0n);
  assert.notEqual(again.ps, null, "its pixel payload is leased again");
});
