// Source: trinity/trinity/Eve/EveComponentRegistry.h
// Hand-maintained after promotion from generated schema intake.
import { meta, type } from "#schema";
import { IEveComponentCollection } from "./IEveComponentCollection.js";

/**
 * Stores entities belonging to one Eve component type.
 *
 * @carbon
 */
@meta.define({
  name: "EveComponentCollection",
  inherit: [ IEveComponentCollection ]
})
export class EveComponentCollection extends IEveComponentCollection
{

  /**
   * m_name (const char*)
   *
   * @carbon
   */
  @type.string
  name = "";

  /**
   * m_bit (uint32_t)
   *
   * @carbon
   */
  @type.uint32
  bit = 0;

  /**
   * m_collection (std::vector<T*>)
   *
   * @carbon
   */
  @type.array("T")
  collection = [];

  /**
   * Carbon's only constructor (EveComponentRegistry.h:136-142): the bit is
   * `1 << id` as a uint32, and the name is kept. Carbon has no default
   * constructor; the JavaScript one leaves both at their defaults.
   * @param {number} id The collection's index in the registry, 0 to 31.
   * @param {string} name The component name.
   * @returns {EveComponentCollection}
   * @carbon
   */
  static create__IdName(id, name)
  {
    const collection = new EveComponentCollection();
    collection.bit = (1 << id) >>> 0;
    collection.name = name;
    return collection;
  }

  /**
   * Appends an entity and returns the index it was stored at, which the registry
   * records on the entity.
   *
   * @implemented
   * @carbon
   * @param {EveEntity} entity The entity to append.
   * @returns {number} The index the entity was stored at.
   */
  Add(entity)
  {
    const index = this.collection.length;
    this.collection.push(entity);
    return index;
  }

  /**
   * Removes the entry at an index by moving the last element into its place and
   * returns that moved entity so the caller can fix up its stored index, or null
   * when nothing moved (EveComponentRegistry.h:163-174). Removing the only or
   * the last element moves nothing, whatever the index.
   *
   * Carbon indexes m_collection unchecked; an index it would write outside the
   * collection, or a pop from an empty one, throws a RangeError here.
   *
   * @implemented
   * @param {number} index Index of the entity to remove.
   * @returns {object|null} The entity moved into index, or null.
   * @throws {RangeError} When the write at index or the pop falls outside the collection.
   * @carbon
   */
  SwapWithBack(index)
  {
    const size = this.collection.length;
    let swappedEntity = null;

    if (size !== 1 && index !== size - 1)
    {
      if (!(Number.isInteger(index) && index >= 0 && index < size))
      {
        throw new RangeError(`EveComponentCollection.SwapWithBack: index ${index} out of range, size is ${size}.`);
      }
      this.collection[index] = this.collection[size - 1];
      swappedEntity = this.collection[index];
    }

    if (size === 0)
    {
      throw new RangeError("EveComponentCollection.SwapWithBack: pop_back on an empty collection.");
    }
    this.collection.pop();
    return swappedEntity;
  }

  /**
   * Drops all entities from the collection without touching their stored
   * component state.
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    this.collection.length = 0;
  }

  /**
   * Returns the single mask bit the registry assigned to this collection, used
   * as the key for an entity's per-component index.
   *
   * @implemented
   * @carbon
   * @returns {number} The collection's mask bit.
   */
  GetBit()
  {
    return this.bit;
  }

  /**
   * Returns the number of entities currently in the collection.
   *
   * @implemented
   * @carbon
   * @returns {number} The entity count.
   */
  Size()
  {
    return this.collection.length;
  }

}
