import { CjsGraph } from "../CjsGraph.js";

/**
 * A member that holds a list of objects: BlueList, a plain array or a structure list.
 * @cjs No single Carbon donor. Holds no graph logic: CjsGraph walks each item, and this is what the
 * walk calls for such a member.
 */
export class CjsGraphTypeList
{

  /**
   * Returns a plain array of item values; a null item stays null.
   * Modelled on: YamlWriter's list rule (IRootWriter.WriteList).
   * @cjs
   */
  Get(target, key, member, options)
  {
    let list = target[key];
    // Internal embedded reads share the write operation's staged list contents.
    for (let index = (options.listEdits?.length ?? 0) - 1; index >= 0; index--)
    {
      if (options.listEdits[index].cancelled || options.listEdits[index].list !== list) continue;
      list = options.listEdits[index].items;
      break;
    }
    const type = member.edgeType;
    const values = new Array(list.length); // alloc: the returned plain array.

    for (let i = 0; i < list.length; i++)
    {
      values[i] = list[i] === null ? null : CjsGraph.getObject(list[i], type, options);
    }

    return values;
  }

  /**
   * Replaces the list's contents in place: objects stay, bags are new, the rest are removed.
   * A value that already matches the list is no change, and order counts: the same objects
   * in another order are a change. A null empties the list, keeping the list object; a structure-list load keeps
   * the rows the list holds and appends none (CE-240).
   * Returns false, or the whole new contents as a plain array.
   * @cjs No positional matching of objects. A list that sends events waits for the end of the
   * operation, because they need the old items still in place. A list with neither is
   * written here, raw (BlueListUtil.h:206-210). A copy rebuilds unless both sides are empty.
   */
  Set(target, key, value, member, options)
  {
    if (value === null && target[key] === null) return false;

    const source = value ?? [];
    const { owner } = options;
    const type = member.edgeType;
    const list = target[key] ??= []; // alloc: a member holding no list gets one.

    if (options.importContext) options.importContext.cancelListRead(list);
    if (source === list) return false;
    if (member.edgeKind === "embed") return this._setRows(list, source, type, options);
    if (list.length === 0 && source.length === 0 && !CjsGraph.isLoadingList(options)) return false;
    if (!CjsGraph.isWritingAll(options) && CjsGraph.isListLike(list, source, type, options)) return false;

    const items = new Array(source.length); // alloc: the change record, and the new contents.
    const staged = CjsGraph.isListStaged(list, owner, options);

    for (let i = 0; i < source.length; i++)
    {
      items[i] = this._getItem(source[i], staged ? items : list, i, items, type, options);
    }

    if (staged)
    {
      const edit = { owner, list, items, readOptions: options.importContext ? options : null, creating: options.creating };
      if (options.importContext) edit.cancel = () =>
      {
        edit.cancelled = true;
        const changes = options.completions.get(owner)?.changes;
        if (changes && changes[member.name] === items) delete changes[member.name];
        for (let index = options.pending.length - 1; index >= 0; index--)
        {
          const entry = options.pending[index];
          if (entry.holder === items || entry.record === items) options.pending.splice(index, 1);
        }
      };
      options.listEdits.push(edit);
      return items;
    }

    list.length = items.length;
    for (let i = 0; i < items.length; i++) list[i] = items[i];

    return items;
  }

  /**
   * Resolves one incoming item; a forward reference holds its slot with null.
   * @cjs
   */
  _getItem(value, list, index, items, type, options)
  {
    if (value === null || !CjsGraph.isPlain(value)) return value;
    if (value._ref === undefined) return CjsGraph.createObject(value, type, options);

    const object = options.anchors.get(value._ref);
    if (object !== undefined)
    {
      CjsGraph._getObjectInfo(object, type);
      return object;
    }

    CjsGraph.deferReference(list, index, value._ref, type, items, index, options);
    return null;
  }

  /**
   * Reads records into a structure list's rows. A load appends them to the rows the list holds, as Carbon's
   * DictReader does (blue/src/DictReader.cpp:533-654), so a constructor's rows stay first.
   * Modelled on: Blue::DictReader::ReadStructureList.
   * @cjs A set into a live object writes the rows by position: rows are values with no identity, so they reuse
   * their position. A _ref fills its row after every source is read; completion decides whether it changed.
   */
  _setRows(list, source, type, options)
  {
    // Quirk, reproduced (CE-240): Carbon's DictReader and YamlReader append, its BlackReader replaces the rows.
    const start = CjsGraph.isLoadingList(options) ? list.length : 0;
    let changed = start > 0 ? source.length > 0 : list.length !== source.length;
    const tracking = !CjsGraph.isWritingAll(options), resized = changed, pendingStart = options.pending.length;
    let deferred = null;

    for (let index = 0; index < source.length; index++)
    {
      const i = start + index;
      const held = i < list.length && list[i] !== null;

      if (CjsGraph.isReference(source[index]))
      {
        if (!held) list[i] = CjsGraph.createObject({}, type, options);
        const fill = CjsGraph.deferValues(list[i], source[index], type, options);
        if (options.importContext) fill.list = list;
        if (tracking)
        {
          deferred ??= { definite: resized, rows: [] };
          deferred.definite ||= !held;
          fill.object = list[i];
          fill.changes = false;
          deferred.rows.push(fill);
        }
        changed = true;
        continue;
      }

      const values = CjsGraph.getEmbeddedValues(source[index], options);

      if (held)
      {
        const changes = CjsGraph.setObject(list[i], values, type, options);
        if (changes !== false) changed = true;
        if (tracking && changes !== false)
        {
          deferred ??= { definite: resized, rows: [] };
          deferred.rows.push({ object: list[i], changes });
        }
      }
      else
      {
        list[i] = CjsGraph.createObject(values, type, options);
        if (tracking)
        {
          deferred ??= { definite: resized, rows: [] };
          deferred.definite = true;
        }
        changed = true;
      }
    }

    list.length = start + source.length;
    if (deferred && options.pending.length > pendingStart) options.deferred = deferred;
    return changed ? Array.from(list) : false;
  }

  /**
   * Tests valid input.
   * @cjs The graph operation calls it, and passes null around it.
   */
  IsValidValue(value)
  {
    return Array.isArray(value);
  }


  /** Stable class identity. */
  static className = "CjsGraphTypeList";

}
