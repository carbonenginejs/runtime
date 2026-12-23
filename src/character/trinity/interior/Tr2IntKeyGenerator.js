// Source: trinity/trinity/Interior/Tr2InteriorRenderBatch.h
import { meta } from "#schema";

/**
 * Stable-sort policy for interior render batches.
 *
 * @carbon
 */
@meta.define("Tr2IntKeyGenerator")
export class Tr2IntKeyGenerator
{

  /**
   * Carbon static comparator for interior render batches: a lower rendering mode sorts first, and within the
   * alpha mode (4) a lower depth sorts first; other equal modes keep their order.
   *
   * @implemented
   * @param {Tr2RenderBatch} batch1 A batch.
   * @param {Tr2RenderBatch} batch2 The batch it is compared with.
   * @returns {boolean} Whether batch1 sorts before batch2.
   * @carbon
   */
  static Less(batch1, batch2)
  {
    if (batch1.renderingMode < batch2.renderingMode) return true;
    if (batch1.renderingMode > batch2.renderingMode) return false;
    return batch1.renderingMode === 4 ? batch1.depth < batch2.depth : false;
  }

  /**
   * Carbon requests stable sorting so authored decal order is preserved.
   *
   * @implemented
   * @returns {number} 2, `RENDERBATCHSORTTYPE_STABLE_SORT`.
   * @carbon
   */
  static GetSortType()
  {
    return 2;
  }

  /** @carbon */
  static ALLOW_GDPR = false;

}
