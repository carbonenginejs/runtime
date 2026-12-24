import { type, meta } from "#schema";
// Source: trinity/Eve/EveSpaceScene.h  (BatchMap typedef)
//   trinity/Eve/EveSpaceScene.cpp (GetBatchesFromRenderables / FinalizeBatches / ClearBatches)
//
// GPU-free scene batch collection. Wraps Carbon's BatchMap (one accumulator per
// TriBatchType) plus the GetBatchesFromRenderables/FinalizeBatches/ClearBatches
// flow, exposed as methods on a cohesive object rather than a free function. The
// engine adapter reads the finalized per-type accumulators and issues draws.
import { TriBatchType } from "#consts/graphics";
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";
import { TriRenderBatchAccumulator, DefaultKeyGenerator, EffectKeyGenerator } from "./TriRenderBatch/index.js";


/**
 * One render-batch accumulator per TriBatchType, with the scene-level collect,
 * finalize and clear flow over them.
 * The Modelled on line records Carbon's BatchMap typedef and scene batch flow.
 * The JavaScript wrapper keeps its published name in `./trinity/core`.
 *
 * Modelled on: EveSpaceScene::BatchMap (trinity/trinity/Eve/EveSpaceScene.h:203)
 */
export class TriRenderBatchMap
{
  /**
   * Carbon's BatchMap (EveSpaceScene.h): the accumulator for each collected
   * TriBatchType, filled by the constructor.
   */
  accumulators = new Map();

  /** The accumulators in insertion order, for the per-frame walks. */
  _accumulatorList = [];

  /** The accumulators indexed by TriBatchType, for the per-frame lookups; a type not collected has no entry. */
  _accumulatorByType = [];

  // batchTypes: iterable of TriBatchType values to collect. createAccumulator:
  // optional (batchType) => accumulator factory. The default matches Carbon's
  // key-generator selection: order-preserving for TRANSPARENT (the producer
  // inserts back-to-front), effect-sorted for everything else.

  /**
   * Creates one accumulator per requested batch type; by default TRANSPARENT
   * gets the order-preserving key generator (the producer inserts back-to-front)
   * and every other type the effect-sorted one.
   *
   * @param {Iterable<number>} batchTypes The `TriBatchType` values to collect.
   * @param {Function|null} [createAccumulator=null] Creates the accumulator for one batch type, or null for the default.
   */
  constructor(batchTypes, createAccumulator = null)
  {
    const factory = createAccumulator ?? ((batchType) => new TriRenderBatchAccumulator(
      batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT ? DefaultKeyGenerator : EffectKeyGenerator));
    for (const batchType of batchTypes)
    {
      const accumulator = factory(batchType);
      this.accumulators.set(batchType, accumulator);
      this._accumulatorList.push(accumulator);
      this._accumulatorByType[batchType] = accumulator;
    }
  }

  /**
   * The accumulator for one batch type, or null when that type is not collected.
   *
   * @param {number} batchType The `TriBatchType`.
   * @returns {ITriRenderBatchAccumulator|null} The accumulator, or null.
   */
  GetAccumulator(batchType)
  {
    return this._accumulatorByType[batchType] ?? null;
  }

  // Bind the per-object-data store (from the render context) onto every
  // accumulator - GetPerObjectData Allocs pooled records through it.

  /**
   * Binds the per-object-data store onto every accumulator, since
   * GetPerObjectData leases pooled records through it; returns this for
   * chaining.
   *
   * @param {TriPoolAllocator|null} store The per-object-data store.
   * @returns {TriRenderBatchMap} This map.
   */
  SetTriPoolAllocator(store)
  {
    for (let i = 0; i < this._accumulatorList.length; i++)
    {
      this._accumulatorList[i].SetTriPoolAllocator(store);
    }

    return this;
  }

  /**
   * The collected batch types, in insertion order, as a new array.
   *
   * @returns {Array<number>} The `TriBatchType` values.
   */
  GetBatchTypes()
  {
    return Array.from(this.accumulators.keys());
  }

  // Serial form of Carbon GetBatchesFromRenderables: one GetPerObjectData per
  // renderable (keyed off the pool accumulator, by convention the OPAQUE one),
  // then GetBatches into each registered batch type. Renderables are expected
  // pre-culled; visibility/frustum filtering is a scene concern upstream.

  /**
   * Serial form of Carbon's GetBatchesFromRenderables: one GetPerObjectData per
   * renderable, keyed off the pool accumulator (by convention the OPAQUE one),
   * then GetBatches into every registered batch type. Renderables are expected
   * pre-culled.
   *
   * @param {Iterable<ITr2Renderable>|null} renderables The renderables; null entries are skipped.
   * @param {number} [reason] The `Tr2RenderReason`; defaults to `TR2RENDERREASON_NORMAL`.
   */
  CollectFromRenderables(renderables, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    if (!renderables) return;

    const poolAccumulator = this.accumulators.get(TriBatchType.TRIBATCHTYPE_OPAQUE)
      ?? this.accumulators.values().next().value
      ?? null;

    for (const renderable of renderables)
    {
      if (!renderable) continue;

      const perObjectData = renderable.GetPerObjectData(poolAccumulator);
      for (const [ batchType, accumulator ] of this.accumulators)
      {
        renderable.GetBatches(accumulator, batchType, perObjectData, reason);
      }
    }
  }

  /**
   * Sorts and group-counts every accumulator.
   *
   * Calls `Finalize` on each accumulator.
   */
  Finalize()
  {
    for (let i = 0; i < this._accumulatorList.length; i++) this._accumulatorList[i].Finalize();
  }

  /**
   * Clears every accumulator; the accumulators themselves are retained and
   * reused next frame.
   */
  Clear()
  {
    for (let i = 0; i < this._accumulatorList.length; i++) this._accumulatorList[i].Clear();
  }

  /**
   * Total batches collected across every batch type.
   *
   * @returns {number} The batch count.
   */
  GetBatchCount()
  {
    let count = 0;
    for (const accumulator of this.accumulators.values()) count += accumulator.GetBatchCount();
    return count;
  }
}

meta.define(TriRenderBatchMap, { name: "TriRenderBatchMap" });
