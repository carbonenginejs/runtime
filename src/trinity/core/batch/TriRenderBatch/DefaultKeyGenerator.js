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
