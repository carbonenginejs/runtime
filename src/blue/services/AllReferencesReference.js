// Source: blue/src/AllReferences.h:23-35
// Source: blue/src/AllReferences.cpp:9-17
//
// Carbon nests this struct privately in `AllReferences`; it is reachable as
// `AllReferences.Reference` and is not exported from the folder's index.

/**
 * `AllReferences::Reference` (AllReferences.h:23-35): one place that holds an object, stamped with the generation
 * that last saw it.
 *
 * Carbon: AllReferences::Reference (blue/src/AllReferences.h:23-35)
 */
export class AllReferencesReference
{
  /** Not a graph class: it is never hydrated or written. */
  static className = "AllReferences::Reference";

  /**
   * The object holding the reference: the member's owner, or the collection holding a list or dict item.
   * @type {?object}
   */
  parent = null;

  /**
   * The member's row, for an attribute reference; Carbon's `attr`, in a union with `index`.
   *
   * @adapted the union is two fields; JavaScript has no unions. Equals compares the one `isAttribute` selects.
   * @type {?object}
   */
  attr = null;

  /**
   * The item's position in a list, or its key in a dict; Carbon's `index`, in a union with `attr`.
   *
   * @adapted a dict item holds its key, which CjsGraph.enumerateChildren gives, where Carbon holds the item's
   *   position and reads the key back through `IBlueDict::GetKey` (AllReferences.cpp:186-189).
   * @type {number|string|*}
   */
  index = 0;

  /**
   * The generation that last saw this reference.
   * @type {number}
   */
  generation = 0;

  /**
   * True for an attribute reference, false for a list or dict item.
   * @type {boolean}
   */
  isAttribute = false;

  /**
   * Carbon's `operator==` (AllReferences.cpp:9-12): the same parent, the same form, and the same member or index.
   * The generation is not compared.
   *
   * @renamed operator==
   * @adapted Carbon compares `attr`, which reads the union's bits whichever field is in use; the union is two fields
   *   here, so the one `isAttribute` selects is compared.
   * @param {AllReferencesReference} other The other reference.
   * @returns {boolean} True when both name the same place.
   */
  Equals(other)
  {
    return this.parent === other.parent && this.isAttribute === other.isAttribute &&
      (this.isAttribute ? this.attr === other.attr : this.index === other.index);
  }

  /**
   * Carbon's `operator!=` (AllReferences.cpp:14-17).
   *
   * @renamed operator!=
   * @param {AllReferencesReference} other The other reference.
   * @returns {boolean} True when they name different places.
   */
  NotEquals(other)
  {
    return !this.Equals(other);
  }

  /**
   * Carbon's implicit copy assignment (AllReferences.h:23-35 declares no `operator=`, so every member is copied),
   * which JavaScript cannot overload.
   *
   * @renamed operator=
   * @param {AllReferencesReference} other The reference to copy.
   * @returns {AllReferencesReference} This reference.
   */
  Copy(other)
  {
    this.parent = other.parent;
    this.attr = other.attr;
    this.index = other.index;
    this.generation = other.generation;
    this.isAttribute = other.isAttribute;
    return this;
  }
}
