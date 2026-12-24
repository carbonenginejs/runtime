import { type, meta } from "#schema";
// CarbonEngineJS composition class (no Carbon counterpart).
//
// Library-level batch orchestrator: one per backend/CjsLibrary. Owns the
// producer registry ({ type -> { Build, Realize } } plus scene-global
// collectors) and the per-frame collection flow:
//
//   prepare-if-stale -> build data batches -> finalize -> expose accumulators
//
// The producer registers its concrete hooks at composition time (fail-closed
// via Initialize); Build hooks emit Tr2RenderBatch DATA into the
// per-TriBatchType accumulators.
//
// Realize is an optional producer-owned preparation hook. Each producer owns
// its actual resource/geometry lifecycle; there is no shared rebuild token bus.
import { TriBatchType } from "#consts/graphics";
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";
import { TriRenderBatchMap } from "./TriRenderBatchMap.js";

const DEFAULT_BATCH_TYPES = [
  TriBatchType.TRIBATCHTYPE_OPAQUE,
  TriBatchType.TRIBATCHTYPE_DECAL,
  TriBatchType.TRIBATCHTYPE_TRANSPARENT,
  TriBatchType.TRIBATCHTYPE_ADDITIVE,
  TriBatchType.TRIBATCHTYPE_DEPTH
];

function fail(message)
{
  throw new Error(`CjsBatchManager: ${message}`);
}

/**
 * Owns the per-library render-batch producer and collector registry and drives
 * the per-frame flow of prepare, build, finalize into one accumulator
 * per batch type.
 */
export class CjsBatchManager
{
  /** The registered producers by type: their Build and optional Realize hooks. */
  _producers = new Map();

  /** The registered scene-global collectors by name. */
  _collectors = new Map();

  /** The collectors in registration order, for the per-frame walk. */
  _collectorList = [];

  /** The batch types collected, set at construction. */
  _batchTypes = null;

  /** The producer types Initialize requires. */
  _requiredTypes = null;

  /** Makes one accumulator per batch type. */
  _createAccumulator = null;

  /** The TriRenderBatchMap Initialize builds, or null before. */
  _batchMap = null;

  /** Whether Initialize has run; registration is refused after it. */
  _initialized = false;

  // batchTypes: TriBatchType values collected each frame. requiredTypes:
  // producer type names that MUST be registered before Initialize succeeds.
  // createAccumulator: optional (batchType) => accumulator factory forwarded to
  // the TriRenderBatchMap (e.g. an order-preserving accumulator for TRANSPARENT).

  /**
   * Configures which TriBatchType values are collected, which producer types
   * Initialize must find registered, and an optional per-batch-type accumulator
   * factory.
   *
   * @param {object} [options={}] The configuration.
   * @param {Array<number>} [options.batchTypes] The `TriBatchType` values to collect; defaults to the standard list.
   * @param {Array<string>} [options.requiredTypes=[]] Producer types Initialize requires to be registered.
   * @param {Function|null} [options.createAccumulator=null] Creates the accumulator for one batch type, or null for the default.
   */
  constructor({ batchTypes = DEFAULT_BATCH_TYPES, requiredTypes = [], createAccumulator = null } = {})
  {
    this._batchTypes = Array.from(batchTypes);
    this._requiredTypes = Array.from(requiredTypes);
    this._createAccumulator = createAccumulator;
  }

  // Registers producer hooks: [{ type, Build, Realize? }]. Build(renderable,
  // batchMap, perObjectData, reason) emits data batches; Realize(renderable) is
  // producer-owned preparation seam. Registration closes at Initialize.

  /**
   * Registers producer hooks given as { type, Build, Realize? } entries,
   * rejecting duplicates and malformed entries; registration closes once
   * Initialize has run. Returns this for chaining.
   *
   * @param {Array<{type: string, Build: Function, Realize: (Function|undefined)}>} entries The producer entries.
   * @returns {CjsBatchManager} This manager.
   * @throws {Error} After Initialize, for a non-array, or for an entry with an empty or duplicate type.
   */
  Register(entries)
  {
    if (this._initialized) fail("Register must be called before Initialize");
    if (!Array.isArray(entries)) fail("Register expects an array of { type, Build, Realize? } entries");

    for (const entry of entries)
    {
      const type = entry.type;
      if (typeof type !== "string" || !type) fail("producer entry requires a non-empty string type");
      if (this._producers.has(type)) fail(`producer type "${type}" is already registered`);
      this._producers.set(type, { Build: entry.Build, Realize: entry.Realize ?? null });
    }
    return this;
  }

  // Registers a scene-global collector (the quad renderer's batches):
  // Collect(renderables, batchMap, reason) runs once per frame before the
  // per-renderable pass, where Carbon's GatherBatches commits the quad
  // renderer's batches (EveSpaceScene.cpp:1571-1575).

  /**
   * Registers a scene-global collector whose Collect runs once per frame before
   * the per-renderable pass; must also be called before Initialize.
   *
   * @param {string} name The collector's unique name.
   * @param {object} collector An object with a `Collect(renderables, batchMap, reason)` method.
   * @returns {CjsBatchManager} This manager.
   * @throws {Error} After Initialize, or for an empty or duplicate name.
   */
  RegisterCollector(name, collector)
  {
    if (this._initialized) fail("RegisterCollector must be called before Initialize");
    if (typeof name !== "string" || !name) fail("collector requires a non-empty string name");
    if (this._collectors.has(name)) fail(`collector "${name}" is already registered`);
    this._collectors.set(name, collector);
    this._collectorList.push(collector);
    return this;
  }

  // Fail-closed gate: throws if a required producer type has no registration.
  // Creates the per-TriBatchType accumulator map and closes the registry.

  /**
   * Fail-closed gate: throws when any required producer type is unregistered,
   * then creates the per-batch-type accumulator map and closes the registry.
   *
   * @returns {CjsBatchManager} This manager.
   * @throws {Error} When called twice, or when a required producer type is not registered.
   */
  Initialize()
  {
    if (this._initialized) fail("Initialize was already called");

    const missing = this._requiredTypes.filter(type => !this._producers.has(type));
    if (missing.length)
    {
      fail(`required producer type(s) not registered: ${missing.join(", ")}`);
    }

    this._batchMap = new TriRenderBatchMap(this._batchTypes, this._createAccumulator);
    this._initialized = true;
    return this;
  }

  /**
   * Whether Initialize has run and the batch map exists.
   *
   * @returns {boolean} True after Initialize.
   */
  IsInitialized()
  {
    return this._initialized;
  }

  // The neutral per-frame CPU collection. Renderables are expected pre-culled
  // (visibility is a scene concern). Faithful to Carbon's two-phase flow
  // (EveSpaceScene.cpp GetBatchesFromRenderables + PrepareTransparentBatch):
  //
  // 1. Per renderable: run the Realize hook when its producer registered one
  //    (it is expected to fast-exit when current), obtain per-object
  //    data once (pool = OPAQUE accumulator), then dispatch the registered Build
  //    hook or fall back to the renderable's GetBatches per NON-TRANSPARENT batch
  //    type. Renderables reporting HasTransparentBatches are gathered with
  //    their GetSortValue distance.
  // 2. Transparent pass: sort front-to-back, iterate back-to-front, allocating
  //    fresh per-object data from the TRANSPARENT accumulator per renderable -
  //    insertion order IS the draw order (order-preserving accumulator).
  //
  // Scene-global collectors run first, before the renderables, as Carbon's
  // GatherBatches commits the quads (cpp:1571-1575); Finalize sorts/group-counts every
  // accumulator. renderContext supplies the relocated view position (Carbon
  // reads a renderer global). Returns the finalized batch map.

  /**
   * Runs the per-frame CPU collection over pre-culled renderables - prepare,
   * the scene-global collectors, per-renderable build into every non-transparent
   * type, then a back-to-front transparent pass - and returns the finalized batch
   * map.
   *
   * @param {Iterable<ITr2Renderable>|null} renderables The pre-culled renderables; null entries are skipped.
   * @param {number} [reason] The `Tr2RenderReason`; defaults to `TR2RENDERREASON_NORMAL`.
   * @param {object|null} [renderContext=null] The context whose pool allocator backs per-object data, or null.
   * @returns {TriRenderBatchMap} The finalized batch map.
   * @throws {Error} Before Initialize.
   */
  Collect(renderables, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL, renderContext = null)
  {
    if (!this._initialized) fail("Collect requires Initialize");

    const TRANSPARENT = TriBatchType.TRIBATCHTYPE_TRANSPARENT;
    const batchMap = this._batchMap;
    batchMap.Clear();

    // Bind the per-object-data store from the render context (built once from
    // the engine at scene setup). GetPerObjectData Allocs pooled records from
    // it; without a store, an eager-fill renderable throws (setup error).
    const store = renderContext ? renderContext.GetTriPoolAllocator() : null;
    if (store) batchMap.SetTriPoolAllocator(store);

    for (let i = 0; i < this._collectorList.length; i++)
    {
      this._collectorList[i].Collect(renderables ?? [], batchMap, reason);
    }

    const collectsTransparent = this._batchTypes.includes(TRANSPARENT);
    const transparents = [];

    if (renderables)
    {
      const poolAccumulator = batchMap.GetAccumulator(TriBatchType.TRIBATCHTYPE_OPAQUE)
        ?? batchMap.GetAccumulator(this._batchTypes[0]);

      for (let i = 0; i < renderables.length; i++)
      {
        const renderable = renderables[i];
        if (!renderable) continue;

        const producer = this._ProducerFor(renderable);
        if (producer && producer.Realize) producer.Realize(renderable);

        const perObjectData = renderable.GetPerObjectData(poolAccumulator);

        if (producer)
        {
          producer.Build(renderable, batchMap, perObjectData, reason);
        }
        else
        {
          for (let j = 0; j < this._batchTypes.length; j++)
          {
            const batchType = this._batchTypes[j];
            if (batchType === TRANSPARENT) continue;
            renderable.GetBatches(
              batchMap.GetAccumulator(batchType), batchType, perObjectData, reason);
          }
        }

        if (collectsTransparent && renderable.HasTransparentBatches())
        {
          transparents.push({
            renderable,
            distance: renderable.GetSortValue()
          });
        }
      }
    }

    if (transparents.length)
    {
      const transparentAccumulator = batchMap.GetAccumulator(TRANSPARENT);
      transparents.sort((a, b) => a.distance - b.distance);
      for (let index = transparents.length - 1; index >= 0; index--)
      {
        const renderable = transparents[index].renderable;
        const perObjectData = renderable.GetPerObjectData(transparentAccumulator);
        renderable.GetBatches(transparentAccumulator, TRANSPARENT, perObjectData, reason);
      }
    }

    batchMap.Finalize();
    return batchMap;
  }

  /**
   * The batch map created by Initialize, or null before it has run.
   *
   * @returns {TriRenderBatchMap|null} The batch map, or null.
   */
  GetBatchMap()
  {
    return this._batchMap;
  }

  /**
   * The accumulator for one batch type, or null when that type is not collected.
   *
   * @param {number} batchType The `TriBatchType`.
   * @returns {ITriRenderBatchAccumulator|null} The accumulator, or null.
   */
  GetAccumulator(batchType)
  {
    return this._batchMap ? this._batchMap.GetAccumulator(batchType) : null;
  }

  /**
   * A copy of the collected batch-type list.
   *
   * @returns {Array<number>} The `TriBatchType` values collected.
   */
  GetBatchTypes()
  {
    return Array.from(this._batchTypes);
  }

  // A renderable DECLARES its producer type (a batchProducerType property); it
  // never owns builder code. Returns null when undeclared (the renderable's own
  // GetBatches implementation applies).

  /**
   * Looks up the producer a renderable declares through its batchProducerType
   * property; null means the renderable's GetBatches path applies.
   *
   * @param {object} renderable The renderable to look up.
   * @returns {{Build: Function, Realize: (Function|null)}|null} The registered producer, or null.
   */
  _ProducerFor(renderable)
  {
    const type = renderable.batchProducerType ?? null;
    return type ? this._producers.get(type) ?? null : null;
  }

}

meta.define("CjsBatchManager")(CjsBatchManager);
