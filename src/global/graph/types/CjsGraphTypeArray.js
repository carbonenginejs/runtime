import { CjsGraph } from "../CjsGraph.js";
import { CjsGraphTypeValues } from "./CjsGraphTypeValues.js";

/**
 * A ported std::vector (VARTYPE.STD_VECTOR, ours), of values or objects: each element is written in the values'
 * order through its item row's handler, in place. A value keeps its element storage, so a write allocates no new
 * typed array; an object is read into the one held at its position when the bag's `_type` names that one's class,
 * as an object member is (CjsGraphTypeObject, CjsGraphTypeIRoot), and is created otherwise.
 *
 * @cjs No Carbon donor: Carbon's VARTYPE has no std::vector (BlueTypes.h:216-262), so a std::vector member is
 *   never exposed. A vector sends no list events, as a std::vector has none.
 */
export class CjsGraphTypeArray extends CjsGraphTypeValues
{

  /**
   * Writes the vector's elements by position. A null empties a vector of objects, keeping the array.
   * Returns false, true for a changed vector of values, or a changed vector of objects' new contents.
   * @cjs A value that already matches a vector of references is no change, as a list's is. A load starts a vector
   *   of embedded objects from empty (ours: Carbon reads no std::vector), so a constructor's items do not show
   *   through a bag that left a default out. Deferred embedded edits settle after their sources are populated.
   */
  Set(target, key, value, member, options)
  {
    if (member.edgeKind === null) return super.Set(target, key, value, member, options);
    if (value === null && target[key] === null) return false;

    const source = value ?? [];
    const list = target[key] ??= []; // alloc: a member holding no array gets one.

    if (source === list) return false;
    if (member.edgeKind === "embed")
    {
      if (CjsGraph.isLoadingList(options)) list.length = 0;
    }
    else if (!CjsGraph.isWritingAll(options) && CjsGraph.isListLike(list, source, member.edgeType, options)) return false;

    // A changed vector of objects is recorded by its new contents, as a list's is: re-reading it would write bags.
    const item = member.item, record = new Array(source.length); // alloc: the change record.
    let changed = list.length !== source.length;
    const tracking = member.edgeKind === "embed" && !CjsGraph.isWritingAll(options);
    const resized = changed, pendingStart = options.pending.length;
    let deferred = null;

    for (let i = 0; i < source.length; i++)
    {
      if (i >= list.length) list[i] = null;
      const held = list[i];

      if (source[i] === null)
      {
        if (list[i] !== null)
        {
          changed = true;
          if (tracking)
          {
            deferred ??= { definite: resized, rows: [] };
            deferred.definite = true;
          }
        }
        list[i] = record[i] = null;
        continue;
      }

      const changes = item.handler.Set(list, i, source[i], item, options);
      if (changes !== false)
      {
        changed = true;
        if (tracking)
        {
          deferred ??= { definite: resized, rows: [] };
          deferred.definite ||= list[i] !== held;
          if (options.deferred?.group)
          {
            deferred.definite ||= options.deferred.group.definite;
            deferred.rows.push(...options.deferred.group.rows);
          }
          else deferred.rows.push({ object: list[i], changes });
        }
      }

      // An element waiting on a _ref fills its own slot of this record once references resolve, as a list's does;
      // left in options, it would stand for the whole member's value.
      if (options.deferred !== null)
      {
        options.deferred.record = record;
        options.deferred.recordKey = i;
        options.deferred = null;
        record[i] = null;
        changed = true;
      }
      else record[i] = list[i];
    }

    list.length = source.length;
    if (deferred && options.pending.length > pendingStart) options.deferred = deferred;
    return changed ? record : false;
  }

  /** Stable class identity. */
  static className = "CjsGraphTypeArray";

}
