// Source: trinity/trinity/TriRenderBatch.h
import { RenderBatchSortType } from "../../../generated/trinityCore/enums.js";
import { OrderOf } from "./Tr2RenderBatch.js";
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
   * @adapted JavaScript has no pointer ordering; the existing per-reference ordinal keeps
   *   equal shader identities contiguous.
   * @carbon
   */
  static Less(batch1, batch2)
  {
    const shaderOrder = OrderOf(batch1.shader) - OrderOf(batch2.shader);
    if (shaderOrder !== 0) return shaderOrder < 0;
    return batch1.vertexDeclaration < batch2.vertexDeclaration;
  }

  /**
   * Selects Carbon's regular sort path.
   *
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
