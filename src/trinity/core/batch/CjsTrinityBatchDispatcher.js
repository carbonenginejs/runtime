import { meta } from "#schema";


/**
 * Minimum renderer contract for a finalized Trinity batch map.
 * Backend-private preparation and encoding details do not belong here.
 */
@meta.define("CjsTrinityBatchDispatcher")
export class CjsTrinityBatchDispatcher
{

  /**
   * Prepares a finalized canonical batch map for later encoding.
   *
   * @param {TriRenderBatchMap} _batchMap The finalized batch map.
   * @abstract
   */
  @meta.abstract
  PrepareBatchMap(_batchMap)
  {
  }

  /**
   * Encodes one canonical batch type from a prepared map into a render pass.
   *
   * @param {*} _pass The renderer's render pass to encode into.
   * @param {*} _preparedBatchMap What `PrepareBatchMap` produced.
   * @param {number} _batchType The `TriBatchType` to encode.
   * @abstract
   */
  @meta.abstract
  EncodeBatchType(_pass, _preparedBatchMap, _batchType)
  {
  }

  /**
   * Releases renderer-owned state associated with a prepared batch map.
   *
   * @param {*} _preparedBatchMap What `PrepareBatchMap` produced.
   * @abstract
   */
  @meta.abstract
  DestroyBatchMap(_preparedBatchMap)
  {
  }

}
