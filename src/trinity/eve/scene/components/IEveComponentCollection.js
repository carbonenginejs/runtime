import { meta } from "#schema";
// Source: trinity/trinity/Eve/EveComponentRegistry.h


/**
 * Carbon IEveComponentCollection (EveComponentRegistry.h:37-47): the
 * registry's type-erased view of one component type's entity collection.
 *
 * @carbon
 */
@meta.define("IEveComponentCollection")
export class IEveComponentCollection
{

  /**
   * Carbon's `bool Add( EveEntity* entity, uint32_t* index )`.
   *
   * Adapted: the output index is the return value (rule 11).
   *
   * @abstract
   * @param {EveEntity} _entity
   * @returns {number} The index the entity was stored at.
   * @carbon
   */
  @meta.abstract
  Add(_entity)
  {
  }

  /**
   * Carbon's `EveEntity* SwapWithBack( uint32_t index )`.
   *
   * @abstract
   * @param {number} _index
   * @returns {EveEntity|null} The entity moved into the slot.
   * @carbon
   */
  @meta.abstract
  SwapWithBack(_index)
  {
  }

  /**
   * Carbon's `void Clear()`.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  Clear()
  {
  }

  /**
   * Carbon's `uint32_t GetBit() const`.
   *
   * @abstract
   * @returns {number}
   * @carbon
   */
  @meta.abstract
  GetBit()
  {
  }

  /**
   * Carbon's `size_t Size() const`.
   *
   * @abstract
   * @returns {number}
   * @carbon
   */
  @meta.abstract
  Size()
  {
  }

}
