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
import { CanBeBinned, SortBatches, Tr2GdprBatchFullPartition, Tr2GdprBatchStableFullPartition, Tr2RenderBatch } from "./Tr2RenderBatch.js";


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
   * The batch objects the two vectors hold, kept across Clear as a vector keeps its capacity: Commit and
   * TransferFrom copy into them, as Carbon's `push_back` copies a batch into its vector (TriRenderBatch.h:333-348),
   * rather than keep the caller's.
   */
  _gdprStore = [];

  /** See _gdprStore. */
  _batchStore = [];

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
  // copy takes the accumulator's rendering mode, as Carbon's does, and the
  // caller may reuse its batch.
  // Returns whether the batch was accepted (JS addition; Carbon returns void).

  /**
   * Collects a batch, dropping invalid ones and routing GDPR-eligible batches
   * (allowed by the key generator, GDR-compatible material, triangle list,
   * indexed) to the GDPR vector. The batch is copied into the vector, as Carbon's
   * `push_back` copies it, and the copy takes the accumulator's rendering mode.
   * Returns whether it was accepted.
   *
   * @param {Tr2RenderBatch} batch The batch to collect.
   * @returns {boolean} False when the batch is invalid and was dropped.
   * @adapted returns whether the batch was accepted; Carbon returns void.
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
      TriRenderBatchAccumulator._Push(this.gdprBatches, this._gdprStore, batch).renderingMode = this.renderingMode;
    }
    else
    {
      TriRenderBatchAccumulator._Push(this.batches, this._batchStore, batch).renderingMode = this.renderingMode;
    }
    return true;
  }

  /**
   * Copies a batch onto the end of a vector, into the next of its store's batch objects, made when the store has
   * none to spare.
   *
   * @param {Array<Tr2RenderBatch>} vector The vector.
   * @param {Array<Tr2RenderBatch>} store The batch objects the vector holds.
   * @param {Tr2RenderBatch} batch The batch to copy.
   * @returns {Tr2RenderBatch} The copy.
   */
  static _Push(vector, store, batch)
  {
    const index = vector.length;
    const copy = (store[index] ?? (store[index] = new Tr2RenderBatch())).Copy(batch);
    vector.push(copy);
    return copy;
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
      for (let index = 0; index < sourceGdpr.length; index++) TriRenderBatchAccumulator._Push(this.gdprBatches, this._gdprStore, sourceGdpr[index]);
    }
    else
    {
      for (let index = 0; index < sourceGdpr.length; index++) TriRenderBatchAccumulator._Push(this.batches, this._batchStore, sourceGdpr[index]);
    }
    for (let index = 0; index < sourceBatches.length; index++) TriRenderBatchAccumulator._Push(this.batches, this._batchStore, sourceBatches[index]);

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
   * Carbon TriRenderBatchAccumulator::Finalize (TriRenderBatch.h:383-410): sorts and group-counts the collected
   * batches: a no-op for the order-preserving key generator, a full bin partition of both vectors for GDPR-enabled
   * ones (the stable partition for a stable-sort generator), and a plain comparator sort otherwise.
   *
   * @adapted JavaScript has no templates: the sort type is read at run time, and Array.sort being stable serves both
   *   sort types; Array.sort takes a three-way comparator, built here from two Less calls
   * @carbon
   */
  Finalize()
  {
    const sortType = this.keyGenerator.GetSortType();
    if (sortType === RenderBatchSortType.RENDERBATCHSORTTYPE_NONE) return;

    if (this.keyGenerator.ALLOW_GDPR)
    {
      const partition = sortType === RenderBatchSortType.RENDERBATCHSORTTYPE_STABLE_SORT
        ? Tr2GdprBatchStableFullPartition : Tr2GdprBatchFullPartition;
      partition(this.gdprBatches);
      partition(this.batches);
      return;
    }

    SortBatches(this.batches, this._compare);
  }

  /**
   * The three-way comparator Finalize sorts with, built from two key-generator Less calls; made once per accumulator.
   *
   * @param {Tr2RenderBatch} batch1 The first batch.
   * @param {Tr2RenderBatch} batch2 The second batch.
   * @returns {number} Negative when batch1 sorts first, positive when batch2 does, 0 when neither.
   */
  _compare = (batch1, batch2) =>
  {
    if (this.keyGenerator.Less(batch1, batch2)) return -1;
    if (this.keyGenerator.Less(batch2, batch1)) return 1;
    return 0;
  };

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
// States: TriRenderBatch.h:319-410. Commit is adapted: it returns whether the batch was accepted. Finalize is
// adapted: the sort type is read at run time and Array.sort is always stable, where Carbon picks sort or stable_sort.
meta.define({
  name: "TriRenderBatchAccumulator",
  chainTo: ITriRenderBatchAccumulator
})(TriRenderBatchAccumulator);
// Carbon gives TriRenderBatchAccumulator no ClassInfo, so this chain is ours.
