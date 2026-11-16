/**
 * Operations for a member that holds a plain array of leaf values, such as matrices or strings.
 *
 * This is a type handler, not a trait or a new Carbon VARTYPE. One instance is shared by every
 * member with the same item handler, which supplies each element's conversion and comparison.
 *
 * @cjs No single Carbon donor: a JS array of values, where object lists use CjsGraphTypeList and a ported
 *   std::vector CjsGraphTypeArray.
 */
export class CjsGraphTypeValues
{



  /**
   * Returns a plain array of element values; a null element stays null.
   * @cjs
   */
  Get(target, key, member, options)
  {
    const list = target[key], item = member.item;
    const values = new Array(list.length); // alloc: the returned plain array.

    for (let i = 0; i < list.length; i++)
    {
      values[i] = list[i] === null ? null : item.handler.Get(list, i, item, options);
    }

    return values;
  }

  /**
   * Writes each element through its handler, keeping the array and any element storage.
   * @cjs A missing element holds null until its handler writes it.
   */
  Set(target, key, value, member, options)
  {
    const list = target[key] ??= [], item = member.item; // alloc: a member holding no array gets one.
    value = CjsGraphTypeValues._unalias(list, value);
    let changed = list.length !== value.length;

    for (let i = 0; i < value.length; i++)
    {
      if (i >= list.length) list[i] = null;

      if (value[i] === null)
      {
        if (list[i] !== null) changed = true;
        list[i] = null;
      }
      else if (item.handler.Set(list, i, value[i], item, options)) changed = true;
    }

    list.length = value.length;
    return changed;
  }

  /**
   * Writes every element with no comparison.
   * @cjs
   */
  Write(target, key, value, member, options)
  {
    const list = target[key] ??= [], item = member.item; // alloc: a member holding no array gets one.
    value = CjsGraphTypeValues._unalias(list, value);

    for (let i = 0; i < value.length; i++)
    {
      if (i >= list.length || value[i] === null) list[i] = null;
      if (value[i] !== null) item.handler.Write(list, i, value[i], item, options);
    }

    list.length = value.length;
  }

  /**
   * Tests exact equality with no tolerance, element by element.
   * @cjs
   */
  IsEqual(stored, value, member)
  {
    const item = member.item;

    if (stored.length !== value.length) return false;

    for (let i = 0; i < value.length; i++)
    {
      if (stored[i] === null || value[i] === null)
      {
        if (stored[i] !== value[i]) return false;
      }
      else if (!item.handler.IsEqual(stored[i], value[i], item)) return false;
    }

    return true;
  }

  /**
   * Tests whether two lists are exactly equal, item by item.
   * @cjs
   */
  IsExactEqual(stored, value, member)
  {
    const item = member.item;

    if (stored.length !== value.length) return false;

    for (let i = 0; i < value.length; i++)
    {
      if (stored[i] === null || value[i] === null)
      {
        if (stored[i] !== value[i]) return false;
      }
      else if (!item.handler.IsExactEqual(stored[i], value[i], item)) return false;
    }

    return true;
  }

  /**
   * Tests valid input: a plain array of null or valid elements.
   * @cjs
   */
  IsValidValue(value, member)
  {
    if (!Array.isArray(value)) return false;

    const item = member.item;

    for (let i = 0; i < value.length; i++)
    {
      if (value[i] !== null && !item.handler.IsValidValue(value[i], item)) return false;
    }

    return true;
  }

  /**
   * Whether Set has nothing to do.
   * @cjs
   */
  IsUnchanged(stored, value, member)
  {
    const item = member.item;

    if (stored.length !== value.length) return false;

    for (let i = 0; i < value.length; i++)
    {
      if (stored[i] === null || value[i] === null)
      {
        if (stored[i] !== value[i]) return false;
      }
      else if (!item.handler.IsUnchanged(stored[i], value[i], item)) return false;
    }

    return true;
  }

  /**
   * The incoming array, or a copy of it in which each element the list holds at another position is copied: each
   * element is written into the storage at its position, so a held element moved elsewhere would be overwritten
   * before it is read. Only typed storage is looked for, which is what a list of values holds; a bag's plain
   * arrays never are, and cost nothing here.
   * @cjs Carbon's values come from Python objects and never share a member's storage (DictReader.cpp:369-392).
   */
  static _unalias(list, value)
  {
    const held = CjsGraphTypeValues._held;
    let filled = false, copy = null;
    for (let i = 0; i < value.length; i++)
    {
      const element = value[i];
      if (!ArrayBuffer.isView(element) || element === list[i]) continue;
      if (!filled) { for (let j = 0; j < list.length; j++) held.add(list[j]); filled = true; }
      if (!held.has(element)) continue;
      copy ??= value.slice(); // alloc: only for an element moved within its own list.
      copy[i] = element.slice(); // alloc: as above.
    }
    held.clear();
    return copy ?? value;
  }

  /** @cjs One Set, reused and left empty: the elements a list holds, while _unalias looks for moved ones. */
  static _held = new Set();

  /** Stable class identity. */
  static className = "CjsGraphTypeValues";

}
