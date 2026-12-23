import { type, meta } from "#schema";
// Source: trinity/trinity/TriRenderBatch.h
//   trinity/TriRenderBatch.cpp
//
// GPU-free CPU render-batch descriptor plus the binning/sort helpers. A batch
// holds opaque references to material/shader/geometry and plain draw arguments;
// it never touches a device. The engine adapter reads a finalized accumulator's
// batches and issues the actual draws (Carbon's Tr2RenderContextBase::RenderBatches*
// dispatch family stays engine-side and is intentionally NOT ported here).

import { TriRenderBatchAreaBlock } from "./TriRenderBatchAreaBlock.js";

// A shared-material list of area blocks (shadow/overlay path). Mirrors
// TriRenderBatchAreaBlocksWithSharedMaterial.

/**
 * Groups the area blocks that draw with one shared shader material on the shadow
 * and overlay path.
 *
 * @carbon
 */
export class TriRenderBatchAreaBlocksWithSharedMaterial extends TriRenderBatchAreaBlock
{
  /**
   * Shared shader material; Carbon's Tr2EffectPtr starts null.
   *
   * @carbon
   */
  shaderMaterial = null;

  /**
   * Blocks drawn with the shared material.
   *
   * @carbon
   */
  areaBlockVector = [];

  /**
   * Starts with no shared material and an empty block vector.
   *
   * Calls the base constructor with no arguments, so the start index and count are 0.
   */
  constructor()
  {
    super();
  }

  /**
   * Compacts the owned block vector into minimal contiguous runs.
   *
   * @implemented
   * @carbon
   */
  Optimize()
  {
    TriRenderBatchAreaBlock.Optimize(this.areaBlockVector);
  }

  /**
   * Empties the block vector while keeping the shared material bound.
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    this.areaBlockVector.length = 0;
  }
}

meta.decorateField(TriRenderBatchAreaBlocksWithSharedMaterial, "shaderMaterial", type.object.ref("Tr2Effect"));
meta.decorateField(TriRenderBatchAreaBlocksWithSharedMaterial, "areaBlockVector", type.object.embed.array(TriRenderBatchAreaBlock));
// States: TriRenderBatch.cpp:61-73, statement for statement.
meta.define({
  name: "TriRenderBatchAreaBlocksWithSharedMaterial",
  chainTo: TriRenderBatchAreaBlock
})(TriRenderBatchAreaBlocksWithSharedMaterial);
// Carbon gives TriRenderBatchAreaBlocksWithSharedMaterial no ClassInfo, so this chain is ours.
