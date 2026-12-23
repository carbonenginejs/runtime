import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/ITr2Renderable.h

/**
 * Trinity-owned contract for objects collected through the renderable path.
 *
 * `IsVisible` keeps Carbon's concrete default; the four batch, transparency,
 * sort-value and per-object-data methods throw on this root. Carbon's direct
 * providers take the interface through the bag's `inherit`, so
 * their model ancestry is unchanged. The batch map, `CjsBatchManager` and the
 * `ReflectionRenderable` component registration call or validate this
 * interface directly rather than probing for methods.
 */
@be.interface("ITr2Renderable")
export class ITr2Renderable extends IRoot
{

  /**
   * Carbon's default visibility answer for a renderable.
   *
   * @param {EveUpdateContext} _updateContext The frame's update context; the default ignores it.
   * @returns {boolean} Always true.
   * @carbon
   */
  IsVisible(_updateContext)
  {
    return true;
  }

  /**
   * Emits batches of the requested type.
   *
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} batchType The `TriBatchType` to emit.
   * @param {Tr2PerObjectData} perObjectData The per-object data the batches use.
   * @param {number} reason The `Tr2RenderReason`; Carbon defaults it to `TR2RENDERREASON_NORMAL`.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetBatches(batches, batchType, perObjectData, reason)
  {
  }

  /**
   * Reports whether a transparent pass is required.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  HasTransparentBatches()
  {
  }

  /**
   * Returns the current transparent-sort value.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetSortValue()
  {
  }

  /**
   * Returns or allocates the renderable's per-object data.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator the data is allocated from.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetPerObjectData(accumulator)
  {
  }
}
