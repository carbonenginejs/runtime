// Source: trinity/trinity/TriRenderBatch.h
import { RenderBatchSortType } from "../../../generated/trinityCore/enums.js";
import { meta } from "#schema";

/**
 * Carbon's DefaultKeyGenerator batch sorting policy.
 *
 * @carbon
 */
@meta.define("DefaultKeyGenerator")
export class DefaultKeyGenerator
{
  /**
   * Carbon's unsorted comparator never requests a reorder.
   *
   * @param {Tr2RenderBatch} _batch1 The first batch; ignored.
   * @param {Tr2RenderBatch} _batch2 The second batch; ignored.
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  static Less(_batch1, _batch2)
  {
    return false;
  }

  /**
   * Selects the unsorted accumulator path.
   *
   * @returns {number} `RENDERBATCHSORTTYPE_NONE`.
   * @implemented
   * @carbon
   */
  static GetSortType()
  {
    return RenderBatchSortType.RENDERBATCHSORTTYPE_NONE;
  }

  /** @carbon */
  static ALLOW_GDPR = false;
}
