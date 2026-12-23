import { type, meta } from "#schema";
// Source: trinity/trinity/TriRenderBatch.h
import { DefaultKeyGenerator } from "./DefaultKeyGenerator.js";
import { RenderBatchSortType } from "../../../generated/trinityCore/enums.js";
//
// GPU-free render-batch accumulator: collects committed batches into two vectors
// (GDPR-eligible and plain), then sorts / group-counts them on Finalize. The
// engine adapter reads GetGdprBatches()/GetBatches()/IsChainedByEffect() from a
// finalized accumulator and issues the actual draws.
import { RenderingMode } from "#consts/graphics";
import { Topology } from "#consts/render-context";

import { ITriRenderBatchAccumulator } from "./ITriRenderBatchAccumulator.js";
import { CanBeBinned, OrderOf, Tr2GdprBatchFullPartition } from "./Tr2RenderBatch.js";


/**
 * Concrete GPU-free batch accumulator: collects committed batches into a
 * GDPR-eligible and a plain vector, then sorts and group-counts them on
 * Finalize.
 *
 * @carbon
 */
export class TriRenderBatchAccumulator extends ITriRenderBatchAccumulator
{
  /**
   * Carbon `m_keyGen` (TriRenderBatch.h:422), the template parameter that
   * decides sorting and GDPR eligibility; Carbon's template default is
   * DefaultKeyGenerator (TriRenderBatch.h:307).
   */
  keyGenerator = DefaultKeyGenerator;

  /**
   * Carbon `std::vector<Tr2RenderBatch> m_gdprBatches` (TriRenderBatch.h:424).
   *
   * @carbon
   */
  gdprBatches = [];

  /**
   * Carbon `std::vector<Tr2RenderBatch> m_batches` (TriRenderBatch.h:425).
   *
   * @carbon
   */
  batches = [];

  /**
   * Creates an empty accumulator whose key generator decides sorting and GDPR
   * eligibility, defaulting to Carbon's unsorted policy.
   *
   * @param {Function} [keyGenerator] The key generator class, `DefaultKeyGenerator` by default.
   */
  constructor(keyGenerator = DefaultKeyGenerator)
  {
    super();
    this.keyGenerator = keyGenerator;
  }

  /**
   * Drops both batch vectors and resets user data and rendering mode to their
   * defaults.
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    this.userData = 0;
    this.renderingMode = RenderingMode.RM_ANY;
    this.gdprBatches.length = 0;
    this.batches.length = 0;
  }

  // Collects a batch. Invalid batches (no shader) are dropped. GDPR-eligible
  // batches (allowed by the key generator, GDR-compatible material, triangle
  // topology, indexed) go to the GDPR vector; the rest to the plain vector. The
  // batch's rendering mode is overwritten with the accumulator's mode (faithful
  // to Carbon). Commit takes ownership of the batch; do not reuse it afterwards.
  // Returns whether the batch was accepted (JS addition; Carbon returns void).

  /**
   * Collects a batch, dropping invalid ones and routing GDPR-eligible batches
   * (allowed by the key generator, GDR-compatible material, triangle list,
   * indexed) to the GDPR vector; the batch's rendering mode is overwritten with
   * the accumulator's and ownership passes here, so the caller must not reuse
   * the batch. Returns whether it was accepted.
   *
   * @param {Tr2RenderBatch} batch The batch to collect.
   * @returns {boolean} False when the batch is invalid and was dropped.
   * @adapted
   * @carbon
   */
  Commit(batch)
  {
    if (!batch.IsValid()) return false;

    if (this.keyGenerator.ALLOW_GDPR
      && batch.material.CompatibleWithGdr()
      && batch.topology === Topology.TOP_TRIANGLES
      && batch.indexBuffer)
    {
      this.gdprBatches.push(batch);
    }
    else
    {
      this.batches.push(batch);
    }
    batch.renderingMode = this.renderingMode;
    return true;
  }

  // Folds another accumulator's batches into this one, then clears the source.
  // Mirrors Carbon TransferFrom (per-thread accumulator merge).

  /**
   * Folds another accumulator's batches into this one and clears the source; the
   * source's GDPR batches land in the plain vector when this accumulator does
   * not allow GDPR.
   *
   * @param {TriRenderBatchAccumulator} source The accumulator whose batches are taken; it is cleared.
   * @implemented
   * @carbon
   */
  TransferFrom(source)
  {
    const sourceGdpr = source.GetGdprBatches();
    const sourceBatches = source.GetBatches();

    if (this.keyGenerator.ALLOW_GDPR)
    {
      for (const batch of sourceGdpr) this.gdprBatches.push(batch);
    }
    else
    {
      for (const batch of sourceGdpr) this.batches.push(batch);
    }
    for (const batch of sourceBatches) this.batches.push(batch);

    source.Clear();
  }

  /**
   * The live GDPR-eligible batch vector, not a copy.
   *
   * @returns {Array<Tr2RenderBatch>} The GDPR batches.
   * @implemented
   * @carbon
   */
  GetGdprBatches()
  {
    return this.gdprBatches;
  }

  /**
   * The live plain batch vector, not a copy.
   *
   * @returns {Array<Tr2RenderBatch>} The plain batches.
   * @implemented
   * @carbon
   */
  GetBatches()
  {
    return this.batches;
  }

  // Sorts and group-counts the collected batches. No-op for the order-preserving
  // key generator; effect/GDPR generators sort both vectors and stamp each
  // bin-run's length onto its leading batch's groupCount.

  /**
   * Sorts and group-counts the collected batches: a no-op for the
   * order-preserving key generator, a full bin partition of both vectors for
   * GDPR-enabled ones, and a plain comparator sort otherwise.
   *
   * @adapted
   * @carbon
   */
  Finalize()
  {
    const sortType = this.keyGenerator.GetSortType();
    if (sortType === RenderBatchSortType.RENDERBATCHSORTTYPE_NONE) return;

    if (this.keyGenerator.ALLOW_GDPR)
    {
      Tr2GdprBatchFullPartition(this.gdprBatches);
      Tr2GdprBatchFullPartition(this.batches);
      return;
    }

    const keyGenerator = this.keyGenerator;
    this.batches.sort((batch1, batch2) =>
    {
      if (keyGenerator.Less(batch1, batch2)) return -1;
      if (keyGenerator.Less(batch2, batch1)) return 1;
      return 0;
    });
  }

  /**
   * Total batches across both vectors.
   *
   * @returns {number} The batch count.
   * @implemented
   * @carbon
   */
  GetBatchCount()
  {
    return this.gdprBatches.length + this.batches.length;
  }

  /**
   * Whether the batches are effect-sorted, so consecutive batches can share one
   * state-set, rather than order-preserving.
   *
   * @returns {boolean} True when the key generator's sort type is not `RENDERBATCHSORTTYPE_NONE`.
   * @implemented
   * @carbon
   */
  IsChainedByEffect()
  {
    return this.keyGenerator.GetSortType() !== RenderBatchSortType.RENDERBATCHSORTTYPE_NONE;
  }
}

meta.decorateField(TriRenderBatchAccumulator, "batches", type.array("Tr2RenderBatch"));
meta.decorateField(TriRenderBatchAccumulator, "gdprBatches", type.array("Tr2RenderBatch"));
// States: TriRenderBatch.h:319-410. Commit is adapted: it stores the batch itself rather than a copy and returns whether it was accepted. Finalize is
// adapted: one partition routine serves both sort types and Array.sort is always stable, where Carbon picks sort or stable_sort.
meta.define({
  name: "TriRenderBatchAccumulator",
  chainTo: ITriRenderBatchAccumulator
})(TriRenderBatchAccumulator);
// Carbon gives TriRenderBatchAccumulator no ClassInfo, so this chain is ours.
