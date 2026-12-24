// Source: trinity/trinity/TriRenderBatch.h
import { RenderBatchSortType } from "../../../generated/trinityCore/enums.js";
import { meta } from "#schema";

/**
 * Carbon's EffectKeyGenerator batch sorting policy.
 *
 * @carbon
 */
@meta.define("EffectKeyGenerator")
export class EffectKeyGenerator
{
  /**
   * Orders shader identities, then vertex declarations.
   *
   * @adapted JavaScript has no pointer ordering; the shader's _orderId, made at construction, keeps equal shader
   *   identities contiguous.
   * @param {Tr2RenderBatch} batch1 The first batch.
   * @param {Tr2RenderBatch} batch2 The second batch.
   * @returns {boolean} True when `batch1` sorts before `batch2`: by shader order, then by vertex declaration.
   * @carbon
   */
  static Less(batch1, batch2)
  {
    if (batch1.shader !== batch2.shader) return batch1.shader._orderId < batch2.shader._orderId;
    return batch1.vertexDeclaration < batch2.vertexDeclaration;
  }

  /**
   * Selects Carbon's regular sort path.
   *
   * @returns {number} `RENDERBATCHSORTTYPE_SORT`.
   * @implemented
   * @carbon
   */
  static GetSortType()
  {
    return RenderBatchSortType.RENDERBATCHSORTTYPE_SORT;
  }

  /** @carbon */
  static ALLOW_GDPR = true;
}
