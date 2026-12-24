import { type, meta } from "#schema";
// Source: trinity/trinity/TriRenderBatch.h
//   trinity/TriRenderBatch.cpp
//
// GPU-free CPU render-batch descriptor plus the binning/sort helpers. A batch
// holds opaque references to material/shader/geometry and plain draw arguments;
// it never touches a device. The engine adapter reads a finalized accumulator's
// batches and issues the actual draws (Carbon's Tr2RenderContextBase::RenderBatches*
// dispatch family stays engine-side and is intentionally NOT ported here).



// A contiguous (startIndex, count) block of mesh groups. Mirrors Carbon
// TriRenderBatchAreaBlock; used by the shadow/overlay area-block paths.

/**
 * A contiguous (startIndex, count) run of mesh groups, as consumed by the shadow
 * and overlay area-block paths.
 *
 * @carbon
 */
export class TriRenderBatchAreaBlock
{
  /**
   * First mesh-group index of the block. Carbon leaves it unset.
   *
   * @carbon
   */
  startIndex = 0;

  /**
   * Number of mesh groups in the block. Carbon leaves it unset.
   *
   * @carbon
   */
  count = 0;

  /**
   * Creates a block covering count groups from startIndex; both are coerced to
   * unsigned integers.
   *
   * @param {number} [startIndex=0] The first group index.
   * @param {number} [count=0] The number of groups.
   */
  // Carbon's empty constructor leaves both members unset (TriRenderBatch.h:26);
  // the two-argument form copies values (TriRenderBatch.h:29).
  constructor(startIndex = 0, count = 0)
  {
    this.startIndex = startIndex >>> 0;
    this.count = count >>> 0;
  }

  // Compacts a set of possibly overlapping/adjacent blocks into the minimal set
  // of contiguous runs, in place. Mirrors TriRenderBatchAreaBlock::Optimize.

  /**
   * Compacts a vector of possibly overlapping or adjacent blocks into the
   * minimal set of contiguous runs, rewriting the caller's array in place and
   * returning it.
   *
   * @param {Array<TriRenderBatchAreaBlock>} areaBlockVector The blocks, rewritten in place.
   * @returns {Array<TriRenderBatchAreaBlock>} `areaBlockVector`.
   * @adapted a JavaScript Set keeps insertion order where std::set sorts: the indices are sorted before the runs are
   *   rebuilt; the vector is returned where Carbon returns nothing
   * @carbon
   */
  static Optimize(areaBlockVector)
  {
    const indices = new Set();
    for (let j = 0; j < areaBlockVector.length; j++)
    {
      const block = areaBlockVector[j];
      for (let i = 0; i < block.count; i++) indices.add(block.startIndex + i);
    }

    const sorted = Array.from(indices).sort((a, b) => a - b);
    areaBlockVector.length = 0;

    let start = -1;
    let run = -1;
    for (let i = 0; i < sorted.length; i++)
    {
      const value = sorted[i];
      if (run >= 0 && value === run + 1)
      {
        run = value;
        continue;
      }
      if (run >= 0) areaBlockVector.push(new TriRenderBatchAreaBlock(start, run - start + 1));
      start = value;
      run = value;
    }
    if (run >= 0) areaBlockVector.push(new TriRenderBatchAreaBlock(start, run - start + 1));
    return areaBlockVector;
  }
}

meta.decorateField(TriRenderBatchAreaBlock, "startIndex", type.uint32);
meta.decorateField(TriRenderBatchAreaBlock, "count", type.uint32);
// State: Optimize is TriRenderBatch.cpp:18-60 (merge into sorted unique runs), adapted only in that it also returns the vector.
meta.define("TriRenderBatchAreaBlock")(TriRenderBatchAreaBlock);
