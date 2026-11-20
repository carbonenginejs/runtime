// Source: blue/src/AllReferences.h:37-42
//
// Carbon nests this struct privately in `AllReferences`; it is reachable as
// `AllReferences.References` and is not exported from the folder's index.
import { AllReferencesReference } from "./AllReferencesReference.js";

/**
 * `AllReferences::References` (AllReferences.h:37-42): every place that holds one object. Most objects have one
 * holder, so the first is held in place and only the others take an array entry.
 *
 * Carbon: AllReferences::References (blue/src/AllReferences.h:37-42)
 */
export class AllReferencesReferences
{
  /** Not a graph class: it is never hydrated or written. */
  static className = "AllReferences::References";

  /**
   * The first holder; Carbon's by-value `Reference first = {}`, so it is never replaced, only copied into.
   * @type {AllReferencesReference}
   */
  first = new AllReferencesReference();

  /**
   * The other holders.
   * @type {AllReferencesReference[]}
   */
  rest = [];

  /**
   * The generation that last reached the object.
   * @type {number}
   */
  generation = 0;
}
