import { ClassInfo } from "./ClassInfo.js";
// Source: blueexposure/include/BlueListUtil.h:172-347,459-476,506-781
import { BLUELISTEVENT } from "#consts/blue";
import * as CcpLog from "#logging";
import { BlueClasses } from "./BlueClasses.js";
import { BeClasses, getRegisteredConstructor } from "./registry.js";
import { IList, LIST_NOINSERT, LIST_NOREMOVE, LIST_NOSWAP } from "./interfaces/IList.js";
import { IListNotify } from "./interfaces/IListNotify.js";
import { ICopierCustomAssignment } from "./interfaces/ICopierCustomAssignment.js";
import { exposure as be } from "#be";

/**
 * HERE BE DRAGONS: `list[i] = item` and `list.length = n` cannot be caught. JavaScript
 * gives an Array subclass no hook for either, and a Proxy costs too much. They skip
 * admission and notification, so the owner is never told. Change a list through its
 * methods. Every Array method that mutates either notifies or, for `fill` and
 * `copyWithin`, throws. `Sort` is Carbon's, and stays silent.
 *
 * A typed object list with Carbon's explicit single-observer mutation methods.
 * Adapted: the row of the member that holds the list replaces C++ template parameters; Array
 * storage replaces the native vector and pointer/reference-count machinery.
 * `push`, `pop`, `shift`, `unshift` and `splice` notify as Carbon's Append, Insert and
 * Remove do, but do not check the item type: a wrong item stays in the list rather than
 * vanishing. `sort` and `reverse` reorder through Swap. Only Append and Insert refuse an
 * item, and they log it. Carbon reaches its vector with neither check nor event
 * (BlueListUtil.h:206-210); code that needs that asks for it deliberately, with
 * `Array.prototype.push.call(list, item)`, and keeps the non-null, correctly typed item
 * invariant itself. This template is not registered as a concrete native List or an
 * automatically constructible specialization. A list takes its item type, class name and
 * flags from the member that holds it; a subclass that no member holds declares its
 * template's item type as a field, as Carbon's `SliceList` (`BlueList<IRoot>`) does.
 *
 * @adapted Carbon's list holds its items in a separate array. The JavaScript list extends Array so that indexed
 *   access uses the list itself.
 */
export class BlueList extends Array
{
  /** Runtime state required by the secondary root interface, allocated on first use. @type {?import("./graph/CjsGraphState.js").CjsGraphState} */
  __cjs = null;

  /** The name Carbon's template registers its exposure under (BlueListUtil.h:239, GetListClsid); never Function.name. */
  static className = "List";

  /** Element-interface constructor items must expose: the row's item type (_GetRow), or a subclass's template type. */
  _itemType = null;

  /** Native element CLSID, or null: from the row's item type (_GetRow), or a subclass's. */
  _className = null;

  /** ListInfo listOps flag word: the row's (_GetRow), or 0. */
  _listOps = 0;

  /** The single IListNotify observer, or null (SetNotify). */
  _notify = null;

  /** Ours: the owner's class that declares the member holding this list, or null when no member has told it (SetMember). */
  _ownerClass = null;

  /** Ours: that member's JavaScript key, or null (SetMember). */
  _memberKey = null;

  /** Ours: that member's row, found on first use (_GetRow). @type {?import("./VarEntry.js").VarEntry} */
  _row = null;

  /**
   * Creates an empty list. Carbon's list takes its owner and ignores it (BlueListUtil.h:463-466); its facts come
   * from the row of the member that holds it (_GetRow).
   */
  constructor()
  {
    super();
  }

  /**
   * Stops observing before the native vector clear. The destruction manager releases the items of a list it ends.
   * Carbon: ~BlueList_Impl (blueexposure/include/BlueListUtil.h:198-204).
   * @adapted No Python debugItems reference exists; JavaScript Unlock cannot count the removed references.
   * @returns {void}
   */
  _Destructor()
  {
    this._notify = null;
    this.Remove(-1);
  }

  /**
   * Ours: tells the list which member holds it, by the owner's class that declares the member and the member's key, so
   * it finds its member row on first use. `type.list`'s field initializer calls it as the owner is made. Carbon's list takes its owner and
   * ignores it (BlueListUtil.h:463-466); its facts come from its template, which a JavaScript list reads from its row.
   *
   * @param {Function} ownerClass The owner's class that declares the member.
   * @param {string} key The member's JavaScript key.
   * @returns {void}
   */
  SetMember(ownerClass, key)
  {
    this._ownerClass = ownerClass;
    this._memberKey = key;
  }

  /**
   * Ours: the row of the member that holds this list, found once: its owner class's object rows, unexposed (CJS)
   * rows included, by the member's key. Finding it sets the list's facts, which Carbon's list has from its template
   * (BlueListUtil.h:455-469): the item type the row names, its class name as `GetClassClsid` gives it (a class its
   * name, an interface none; BlueListUtil.h:72-81) and the row's `listOps`.
   *
   * @returns {import("./VarEntry.js").VarEntry} The row.
   */
  _GetRow()
  {
    if (this._row === null)
    {
      const mask = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
      const row = ClassInfo.exposeToBlue(this._ownerClass).GetAllObjectMembers(mask).find(entry => entry.key === this._memberKey && entry.index === -1);
      const ItemType = getRegisteredConstructor(row.edgeType[0]);
      const info = ClassInfo.findNearest(ItemType);

      this._itemType = ItemType;
      this._className = info.interface ? null : info.classId;
      this._listOps = row.listOps;
      this._row = row;
    }
    return this._row;
  }

  /**
   * @carbon
   * @implemented
   * @returns {number} The number of stored items.
   */
  GetSize()
  {
    return this.length;
  }

  /**
   * Writes the native ListInfo facts without replacing the output record.
   *
   * @carbon
   * @adapted iid is a constructor identity and clsid is the explicit optional
   *   class name; JavaScript record names omit the native m prefix.
   * @param {object} info Caller-owned output record.
   * @returns {void}
   */
  GetInfo(info)
  {
    BlueList._FromRow(this);
    info.iid = this._itemType;
    info.clsid = this._className;
    info.listOps = this._listOps;
    info.notify = this._notify;
  }

  /**
   * Replaces all the contents as ReadList does: Remove(-1), a quiet fill, then LOADFINISHED. An old item the new
   * contents leave out ends.
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:428-477).
   *
   * The graph's list write. Null items are skipped, as ReadList skips them.
   *
   * @param {Array} items The new contents.
   * @returns {void}
   */
  ReplaceItems(items)
  {
    const info = {}, before = Array.from(this);

    this.Remove(-1);
    this.GetInfo(info);
    this.SetNotify(null);

    for (const item of items)
    {
      if (item !== null) this.Append(item);
    }
    BlueList._ReleaseDropped(this, before);

    this.SetNotify(info.notify);
    if (info.notify) info.notify.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, this);
  }

  /**
   * Inserts a typed item, then notifies with its actual index.
   *
   * @carbon
   * @adapted exact mapped identities replace native QI pointer conversion.
   *   Non-integer keys are rejected rather than coerced into native ssize_t.
   *   A refused item is logged; Carbon's refusal is silent to a native caller.
   * @param {number} key Insertion index, or -1 for the old list length.
   * @param {object} value Non-null item exposing the element interface.
   * @returns {boolean} False leaves the list unchanged.
   */
  Insert(key, value)
  {
    if (!BlueList._Admit(this, value)) return false;
    if (!BlueList._RangeCheck(key, this.length, true)) return false;
    BlueList._InsertAt(this, key === -1 ? this.length : key, value);
    return true;
  }

  /**
   * Appends a typed item, then reports the post-insert size as the event key.
   * This native quirk differs from Insert(-1) (BlueListUtil.h:610-615).
   *
   * @carbon
   * @adapted mapped constructor identities replace native QI pointer conversion.
   *   A refused item is logged; Carbon's refusal is silent to a native caller.
   * @param {object} value Non-null item exposing the element interface.
   * @returns {boolean} False leaves the list unchanged.
   */
  Append(value)
  {
    if (!BlueList._Admit(this, value)) return false;
    // The list takes the item, as the QueryInterface of BlueListUtil.h:602 locks it: a pending item is held again.
    BeClasses.graph.desMan.Claim(value);
    Array.prototype.push.call(this, value);
    if (this._notify) this._notify.OnListModified(BLUELISTEVENT.BELIST_INSERTED, this.length, 0, value, this);
    return true;
  }

  /**
   * Removes an item after selecting it, or sends UNLOADSTART before clearing.
   * Empty clears and null entries do not notify; clear emits no REMOVED events.
   * Keys failing RangeCheck return false without mutation (BlueListUtil.h:643-646).
   *
   * @carbon
   * @adapted JavaScript storage replaces the native vector. Carbon unlocks the item, which ends it when the list was its
   *   last holder; JavaScript cannot count holders, so the item stays alive and is its other holders' or the caller's.
   *   `DestructItem` takes out and ends.
   * @param {number} key Item index or -1 to clear.
   * @returns {boolean} Whether the index was valid.
   */
  Remove(key)
  {
    if (key === -1)
    {
      if (!this.length) return true;
      if (this._notify) this._notify.OnListModified(BLUELISTEVENT.BELIST_UNLOADSTART, 0, 0, null, this);
      this.length = 0;
      return true;
    }
    if (!BlueList._RangeCheck(key, this.length, false)) return false;
    const value = this[key];
    for (let i = key + 1; i < this.length; i++) this[i - 1] = this[i];
    this.length--;
    if (value && this._notify) this._notify.OnListModified(BLUELISTEVENT.BELIST_REMOVED, key, 0, value, this);
    return true;
  }

  /**
   * Takes an item out of the list, with Remove's notice, and has it ended: for code that knows the item is finished.
   * The list's own row decides how, as for the desMan's DestructItem: a boundary member's item ends now, another waits
   * for the claims walk, and a weak or not-owned one is only taken out.
   *
   * Ours: Carbon's Remove ends an item only when the list was its last holder (BlueListUtil.h:656-658), which
   * JavaScript cannot count, so the caller says so.
   *
   * @param {object} item The item.
   * @returns {boolean} Whether the list held it.
   */
  DestructItem(item)
  {
    const key = this.FindKey(item);
    if (key === -1) return false;
    this.Remove(key);
    BlueList._release(this, item);
    return true;
  }

  /**
   * Takes every item out of the list, with Clear's one notice, and has each ended as `DestructItem` does.
   *
   * Ours: Carbon's Clear ends the items whose last holder was the list (BlueListUtil.h:625-640).
   *
   * @returns {void}
   */
  DestructAllItems()
  {
    const items = Array.from(this);
    this.Clear();
    for (let i = items.length - 1; i >= 0; i--) if (items[i]) BlueList._release(this, items[i]);
  }

  /**
   * Reads an item, or null when the key fails RangeCheck (BlueListUtil.h:670-678).
   * RangeCheck admits -1, which then reaches vector::at and throws; here that
   * is the RangeError from At.
   *
   * @carbon
   * @adapted a raw hole in the Array reads as null, where Carbon's vector holds a null pointer
   * @param {number} key Item index.
   * @returns {object|null} Item or null.
   * @throws {RangeError} For -1, as vector::at throws std::out_of_range.
   */
  GetAt(key)
  {
    if (!BlueList._RangeCheck(key, this.length, false)) return null;
    return BlueList._At(this, key) ?? null;
  }

  /**
   * Finds the first matching exposed object identity at or after keyFrom.
   * Follows Carbon's order (BlueListUtil.h:681-711): a null value, then
   * RangeCheck on a nonzero keyFrom, then the interface query, each returning -1.
   * RangeCheck admits -1, and Carbon then iterates from begin() - 1 unchecked;
   * the JavaScript list throws a RangeError for that start.
   *
   * @carbon
   * @adapted mapped identities replace QI.
   * @param {object} value Item to find.
   * @param {number} [keyFrom=0] First index to search.
   * @returns {number} Index or -1.
   * @throws {RangeError} For keyFrom -1 with an admitted value.
   */
  FindKey(value, keyFrom = 0)
  {
    if (value === null || value === undefined) return -1;
    if (keyFrom !== 0 && !BlueList._RangeCheck(keyFrom, this.length, false)) return -1;
    if (!BlueList._AcceptsItem(this, value)) return -1;

    if (keyFrom < 0) throw new RangeError(`BlueList.FindKey: keyFrom ${keyFrom} is before the first item.`);
    return Array.prototype.indexOf.call(this, value, keyFrom);
  }

  /**
   * Swaps items and sends SWAPPED, including when both indexes are equal.
   * Keys failing RangeCheck return false (BlueListUtil.h:714-735). RangeCheck
   * admits -1, which then reaches vector::at and throws before any write.
   *
   * @carbon
   * @implemented
   * @param {number} key1 First index.
   * @param {number} key2 Second index.
   * @returns {boolean} Whether both indexes passed RangeCheck.
   * @throws {RangeError} For -1, as vector::at throws std::out_of_range.
   */
  Swap(key1, key2)
  {
    if (!BlueList._RangeCheck(key1, this.length, false)) return false;
    if (!BlueList._RangeCheck(key2, this.length, false)) return false;

    const value = BlueList._At(this, key1);
    this[key1] = BlueList._At(this, key2);
    this[key2] = value;
    if (this._notify) this._notify.OnListModified(BLUELISTEVENT.BELIST_SWAPPED, key1, key2, null, this);
    return true;
  }

  /**
   * Moves an item by shifting the items between, then sends MOVED, including
   * when from equals to. Keys failing RangeCheck return false
   * (BlueListUtil.h:739-768). RangeCheck admits -1, which then reaches
   * vector::at and throws: before any write for from, and after the items
   * above it have shifted for to, exactly as Carbon's loop does.
   *
   * @carbon
   * @implemented
   * @param {number} from Original index.
   * @param {number} to Destination index.
   * @returns {boolean} Whether both indexes passed RangeCheck.
   * @throws {RangeError} For -1, as vector::at throws std::out_of_range.
   */
  Move(from, to)
  {
    if (!BlueList._RangeCheck(from, this.length, false)) return false;
    if (!BlueList._RangeCheck(to, this.length, false)) return false;

    let i = from;
    const value = BlueList._At(this, from);
    for (; i < to; i++) this[i] = BlueList._At(this, i + 1);
    for (; i > to; i--) this[i] = BlueList._At(this, i - 1);
    this[to] = value;
    if (this._notify) this._notify.OnListModified(BLUELISTEVENT.BELIST_MOVED, from, to, null, this);
    return true;
  }

  /**
   * Sorts without notification, passing the opaque context to every comparison.
   *
   * @adapted Carbon's boolean less-than predicate becomes Array.sort's numeric
   *   comparator; equivalent elements use JavaScript's stable ordering.
   * @param {Function} compare Called as (context, a, b), returning whether a < b.
   * @param {*} context Caller-owned comparison context.
   * @returns {void}
   * @carbon
   */
  Sort(compare, context)
  {
    Array.prototype.sort.call(this, (a, b) => compare(context, a, b) ? -1 : compare(context, b, a) ? 1 : 0);
  }

  /**
   * Replaces the list's one observer without sending an event.
   *
   * @carbon
   * @adapted C++ accepts an IListNotify pointer; JS checks nominal composition,
   *   independently of the observer's exposed QueryInterface table.
   * @param {IListNotify|null} notify Observer or null.
   * @returns {void}
   */
  SetNotify(notify)
  {
    if (notify !== null && !BeClasses.DynamicCast(notify, IListNotify))
      throw new TypeError("BlueList.SetNotify requires IListNotify or null.");
    this._notify = notify;
  }

  /**
   * Returns borrowed storage and a snapshot of its size.
   *
   * @carbon
   * @adapted the native pointer/size pair is a named JavaScript record; items is
   *   this same array, so an index write through it does not emit a list notification.
   * @returns {{items: BlueList, size: number}} Borrowed storage and captured size.
   */
  GetAllItems()
  {
    return { items: this, size: this.length };
  }

  /**
   * @carbon
   * @implemented
   * @returns {boolean} Whether clearing succeeded.
   */
  Clear()
  {
    return this.Remove(-1);
  }

  /**
   * Removes first, then inserts the replacement, as native Replace does. The old item ends (`DestructItem`); with key -1
   * Remove empties the list, and each item it held ends.
   * Native quirk: an invalid replacement can therefore leave the old item
   * removed (BlueListUtil.h:273-278); it is not an atomic operation.
   *
   * @carbon
   * @adapted the old item goes to the desMan, where Carbon's Remove unlocks it, as overwriting ends what was there.
   * @param {number} key Item index.
   * @param {object} value Replacement item.
   * @returns {boolean} Whether removal and insertion both succeeded.
   */
  Replace(key, value)
  {
    const removed = key === -1 ? Array.from(this) : [ this[key] ];
    if (!this.Remove(key)) return false;
    // The replacement stays alive across its own removal, as the caller's reference keeps it in Carbon.
    for (const old of removed) if (old && old !== value) BlueList._release(this, old);
    return this.Insert(key, value);
  }

  /**
   * Clears then shares the items from a list of the same configured type.
   *
   * @carbon
   * @adapted JS references replace native Lock calls; generic-template equality is checked explicitly; an item the new
   *   contents leave out goes to the desMan (`_release`), where Carbon's Remove(-1) unlocks it (BlueListUtil.h:342-345).
   *   No per-item insertion or LOADFINISHED event is sent.
   * @param {BlueList} other Source list with identical template facts.
   * @returns {void}
   */
  AssignFrom(other)
  {
    if (!BlueList._SameListType(this, other)) throw new TypeError("BlueList.AssignFrom requires the same configured list type.");
    const before = Array.from(this);
    this.Remove(-1);
    for (let i = 0; i < other.length; i++)
    {
      // Each shared item is taken, as BlueListUtil.h:344-345 locks it.
      BeClasses.graph.desMan.Claim(other[i]);
      Array.prototype.push.call(this, other[i]);
    }
    BlueList._ReleaseDropped(this, before);
  }

  /**
   * Copies items into an existing list, retaining its observer.
   * Clear notifies before pre-sizing; each copied item must expose ItemType.
   * A null copy result or rejected copied type leaves the copied prefix without
   * LOADFINISHED. Nonempty success
   * sends exactly one LOADFINISHED on the destination; empty success sends none.
   *
   * @carbon
   * @adapted the destination's items go to the desMan (`DestructAllItems`), where Carbon's `dest->Remove(-1)` unlocks
   *   them (BlueListUtil.h:513-516). CopyTo returns the copied object or null rather than bool plus an
   *   IRoot out-pointer. Constructor/configuration equality replaces a C++ template
   *   cast. An outer Copier.CopyTo call owns memoization and recursive topology.
   *   Raw nulls or holes violate the typed-list invariant and can throw through
   *   Copier; exceptions propagate without LOADFINISHED or a rollback guarantee.
   * @param {BlueList} other Existing destination with identical template facts.
   * @param {ICopier} copier Copier running the outer operation.
   * @returns {boolean} Whether all items copied and exposed the required type.
   */
  AssignTo(other, copier)
  {
    if (!BlueList._SameListType(this, other)) return false;
    other.DestructAllItems();
    other.length = this.length;
    Array.prototype.fill.call(other, null);
    let i = 0;
    for (; i < this.length; i++)
    {
      const copy = copier.CopyTo(this[i], null);
      try
      {
        if (!BlueList._AcceptsItem(this, copy))
        {
          other.length = i;
          return false;
        }
        // The native QueryInterface acquires the reference stored by the destination.
        copy.Lock();
        other[i] = copy;
      }
      finally
      {
        // The native local IRootPtr releases its temporary after each item, on rejection too.
        if (copy !== null) copy.Unlock();
      }
    }
    if (i && other._notify) other._notify.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, other);
    return true;
  }

  /**
   * Array's push: notifies with Append's key, without its type check.
   *
   * JavaScript callers change a list through Array's names.
   *
   * Carbon: the script append refuses a LIST_NOINSERT list (BluePythonThunkers.cpp:245-249).
   *
   * @param {...object} items Items to append.
   * @returns {number} The new length.
   * @throws {Error} When the list's flags refuse inserts.
   */
  push(...items)
  {
    if (BlueList._ListOps(this) & LIST_NOINSERT) throw new Error("No appends allowed on this list.");
    for (let i = 0; i < items.length; i++)
    {
      if (items[i]) BeClasses.graph.desMan.Claim(items[i]);
      Array.prototype.push.call(this, items[i]);
      if (items[i] && this._notify) this._notify.OnListModified(BLUELISTEVENT.BELIST_INSERTED, this.length, 0, items[i], this);
    }
    return this.length;
  }

  /**
   * Array's pop, through Remove.
   *
   * JavaScript callers change a list through Array's names.
   *
   * Carbon: the script pop refuses a LIST_NOREMOVE list (BluePythonThunkers.cpp:389-393).
   *
   * @returns {object|undefined} The removed item, or undefined for an empty list.
   * @throws {Error} When the list's flags refuse removes.
   */
  pop()
  {
    if (BlueList._ListOps(this) & LIST_NOREMOVE) throw new Error("No pops allowed on this list.");
    if (!this.length) return undefined;
    const value = this[this.length - 1];
    this.Remove(this.length - 1);
    return value;
  }

  /**
   * Array's shift, through Remove.
   *
   * JavaScript callers change a list through Array's names.
   *
   * Carbon: the script pop, which shift is at index 0, refuses a LIST_NOREMOVE list (BluePythonThunkers.cpp:389-393).
   *
   * @returns {object|undefined} The removed item, or undefined for an empty list.
   * @throws {Error} When the list's flags refuse removes.
   */
  shift()
  {
    if (BlueList._ListOps(this) & LIST_NOREMOVE) throw new Error("No pops allowed on this list.");
    if (!this.length) return undefined;
    const value = this[0];
    this.Remove(0);
    return value;
  }

  /**
   * Array's unshift: notifies as Insert does, without its type check.
   *
   * JavaScript callers change a list through Array's names.
   *
   * Carbon: the script insert refuses a LIST_NOINSERT list (BluePythonThunkers.cpp:293-297).
   *
   * @param {...object} items Items to insert at the front.
   * @returns {number} The new length.
   * @throws {TypeError} When the list's flags refuse inserts.
   */
  unshift(...items)
  {
    if (BlueList._ListOps(this) & LIST_NOINSERT) throw new TypeError("No inserts allowed on this list.");
    for (let i = 0; i < items.length; i++) BlueList._InsertAt(this, i, items[i]);
    return this.length;
  }

  /**
   * Array's splice: removes through Remove, then inserts as Insert does without its type
   * check, one event per item. Written out because native splice on an Array subclass is
   * 27-50 times slower than on an Array, measured at 4 to 1024 items.
   *
   * JavaScript callers change a list through Array's names.
   *
   * @param {number} [start] First index; negative counts from the end.
   * @param {number} [deleteCount] Items to remove; omitted means to the end.
   * A splice that removes is refused on a LIST_NOREMOVE list, as the script removeAt is (BluePythonThunkers.cpp:463-467);
   * one that inserts on a LIST_NOINSERT list, as the script insert is (:293-297). A refused splice changes nothing.
   *
   * @param {...object} items Items to insert at start.
   * @returns {object[]} The removed items, in a plain array.
   * @throws {Error|TypeError} When the list's flags refuse the removal or the insert.
   */
  splice(start, deleteCount, ...items)
  {
    const size = this.length;
    const relative = Math.trunc(start) || 0;
    const index = relative < 0 ? Math.max(size + relative, 0) : Math.min(relative, size);

    let count = 0;
    if (arguments.length === 1) count = size - index;
    else if (arguments.length > 1) count = Math.min(Math.max(Math.trunc(deleteCount) || 0, 0), size - index);

    const ops = BlueList._ListOps(this);
    if (count && (ops & LIST_NOREMOVE)) throw new Error("No removes allowed on this list.");
    if (items.length && (ops & LIST_NOINSERT)) throw new TypeError("No inserts allowed on this list.");

    const removed = new Array(count);
    for (let i = 0; i < count; i++)
    {
      removed[i] = this[index];
      this.Remove(index);
    }

    for (let i = 0; i < items.length; i++) BlueList._InsertAt(this, index + i, items[i]);
    return removed;
  }

  /**
   * Array's sort, reaching the order through Swap so an observer hears each step.
   * With no observer, or nothing out of place, it sends nothing.
   *
   * JavaScript callers change a list through Array's names.
   *
   * @param {Function} [compare] Array's numeric comparator.
   * @returns {BlueList} This list.
   */
  sort(compare)
  {
    if (!this._notify) return Array.prototype.sort.call(this, compare);

    const sorted = Array.prototype.slice.call(this).sort(compare);
    for (let i = 0; i < sorted.length; i++)
    {
      if (this[i] !== sorted[i]) this.Swap(i, Array.prototype.indexOf.call(this, sorted[i], i + 1));
    }
    return this;
  }

  /**
   * Array's reverse, through Swap.
   *
   * JavaScript callers change a list through Array's names.
   *
   * Carbon: the script reverse refuses a LIST_NOSWAP list (BluePythonThunkers.cpp:584-588).
   *
   * @returns {BlueList} This list.
   * @throws {Error} When the list's flags refuse swaps.
   */
  reverse()
  {
    if (BlueList._ListOps(this) & LIST_NOSWAP) throw new Error("No reverse allowed on this list.");
    if (!this._notify) return Array.prototype.reverse.call(this);

    for (let i = 0, j = this.length - 1; i < j; i++, j--) this.Swap(i, j);
    return this;
  }

  /**
   * An object list has no use for it, and it would fire no event.
   *
   * @throws {TypeError} Always.
   */
  fill()
  {
    throw new TypeError("BlueList does not support fill.");
  }

  /**
   * An object list has no use for it, and it would fire no event.
   *
   * @throws {TypeError} Always.
   */
  copyWithin()
  {
    throw new TypeError("BlueList does not support copyWithin.");
  }

  /**
   * Opens a slot, stores the value and sends INSERTED. Native splice on an Array subclass is far slower. The list
   * takes the item, as the QueryInterface of BlueListUtil.h:565 locks it: a pending item is held again.
   * @param {BlueList} list List storage.
   * @param {number} index Slot to open.
   * @param {object|null} value Item to store.
   */
  static _InsertAt(list, index, value)
  {
    if (value) BeClasses.graph.desMan.Claim(value);
    for (let i = list.length; i > index; i--) list[i] = list[i - 1];
    list[index] = value;
    if (value && list._notify) list._notify.OnListModified(BLUELISTEVENT.BELIST_INSERTED, index, 0, value, list);
  }

  /**
   * Hands the desMan each item a refilled list held before and no longer holds: it was overwritten.
   * Items still in the list stay held.
   *
   * @param {BlueList} list The refilled list.
   * @param {Iterable<object|null>} before The items the list held before it was refilled.
   */
  static _ReleaseDropped(list, before)
  {
    for (const item of before) if (item && !list.includes(item)) BlueList._release(list, item);
  }

  /**
   * Hands an item the list let go to the desMan, where Carbon's Remove unlocks it (BlueListUtil.h:637, 656): through
   * the row of the member that holds the list (`ReleaseChild`), which decides whether it waits for claims, ends now
   * (a boundary member) or is left alone (a weak or not-owned member). A list no member holds, a subclass that fixes
   * its template's item type such as `SliceList`, goes to `ReleaseListItem`, which queues it for claims.
   * @param {BlueList} list The list that let the item go.
   * @param {object} value The released item.
   */
  static _release(list, value)
  {
    if (list._ownerClass === null) BeClasses.graph.desMan.ReleaseListItem(value);
    else BeClasses.graph.desMan.ReleaseChild(list._GetRow(), value);
  }

  /**
   * Admission for Append and Insert: a refused item is logged, so a drop is never silent. A list with no item type throws.
   * It returns true when `_AcceptsItem` does; otherwise it logs the refusal and returns false.
   *
   * @param {BlueList} list The list.
   * @param {*} value Candidate item.
   * @returns {boolean} Whether the list accepts the item.
   * @throws {TypeError} When a refused item meets a list with no item type.
   */
  static _Admit(list, value)
  {
    if (BlueList._AcceptsItem(list, value)) return true;
    if (list._itemType === null) throw new TypeError("BlueList: a list no member holds needs its item type.");

    const itemInfo = ClassInfo.findNearest(list._itemType);
    const valueInfo = value === null || value === undefined ? null : ClassInfo.findNearest(value.constructor);
    CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "BlueList of %s refused %s",
      itemInfo === null ? list._itemType.name : itemInfo.classId, valueInfo === null ? String(value) : valueInfo.classId);
    return false;
  }

  /**
   * Native QI admission, represented by the exact constructor identity in the exposure table.
   * Only an object whose QueryThisInterface for the list's item type succeeds is accepted.
   *
   * @param {BlueList} list The list.
   * @param {*} value Candidate item.
   * @returns {boolean} Whether the value is an object of the list's item type.
   */
  static _AcceptsItem(list, value)
  {
    BlueList._FromRow(list);
    return value !== null && typeof value === "object" && BeClasses.QueryThisInterface(value, list._itemType, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null;
  }

  /**
   * Ports BlueListBase::RangeCheck (BlueListUtil.h:90-125): -1 is admitted, and
   * insert also admits one past the end. Failure returns false; Carbon also sets a
   * Python IndexError, which has no JS counterpart.
   * Adapted: Carbon's key is ssize_t; a JS Number can be non-integer, so a
   * non-integer key fails the check rather than being coerced.
   * @param {number} key Item key.
   * @param {number} size List size.
   * @param {boolean} insert Whether one past the end is admitted.
   * @returns {boolean} Whether the key is admitted.
   */
  static _RangeCheck(key, size, insert)
  {
    if (!Number.isInteger(key)) return false;
    return insert ? key >= -1 && key <= size : key >= -1 && key < size;
  }

  /**
   * Ports vector::at: an index outside the stored items throws, as
   * std::out_of_range does, instead of reading undefined.
   * @param {BlueList} list List storage.
   * @param {number} index Item index.
   * @returns {object|null|undefined} Stored item; a raw hole reads as undefined.
   * @throws {RangeError} When index is outside [0, length).
   */
  static _At(list, index)
  {
    if (index < 0 || index >= list.length) throw new RangeError(`BlueList: index ${index} out of range, size is ${list.length}.`);
    return list[index];
  }

  /**
   * Ours: a list a member holds takes its facts from the member's row before they are read.
   * A list no member holds is left as it is.
   *
   * @param {BlueList} list The list.
   */
  static _FromRow(list)
  {
    if (list._ownerClass !== null) list._GetRow();
  }

  /**
   * Ours: the list's LISTOPS flags, which the Array-named methods check as Carbon's script methods do.
   * The list's facts are first taken from its member's row.
   *
   * @param {BlueList} list The list.
   * @returns {number} The LISTOPS flags.
   */
  static _ListOps(list)
  {
    BlueList._FromRow(list);
    return list._listOps;
  }

  /**
   * C++ fixes these facts in the list's template type; JavaScript stores them on each list.
   * Two lists are the same type when they share a constructor, item type, class name and LISTOPS flags.
   *
   * @param {BlueList} source The list compared against.
   * @param {*} dest The candidate list.
   * @returns {boolean} Whether `dest` is a list of the same type as `source`.
   */
  static _SameListType(source, dest)
  {
    if (!Array.isArray(dest) || dest.constructor !== source.constructor) return false;

    BlueList._FromRow(source);
    BlueList._FromRow(dest);
    return dest._itemType === source._itemType && dest._className === source._className && dest._listOps === source._listOps;
  }

  /**
   * Ends this object, once: its OnDestruct, then its C++ destruction.
   *
   * Thin forward to the graph, which holds the steps and the state.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call, or if OnDestruct refused.
   * @delegates IList#Destruct
   */
  Destruct(options)
  {
    return IList.prototype.Destruct.call(this, options);
  }

  /**
   * Whether this object is being destructed or has been.
   *
   * Thin forward to the graph.
   *
   * @returns {boolean} False for an object with no state.
   * @delegates IList#IsDestructed
   */
  IsDestructed()
  {
    return IList.prototype.IsDestructed.call(this);
  }

  /**
   * Whether this list is waiting for the destruction manager's claims check.
   * @returns {boolean} Whether it is pending.
   * @delegates IList#IsPendingDestruct
   */
  IsPendingDestruct()
  {
    return IList.prototype.IsPendingDestruct.call(this);
  }

  /**
   * This object's guid, as a graph root's (IRoot.GetGuid).
   *
   * @returns {number} The guid, 1 or more.
   * @delegates IList#GetGuid
   */
  GetGuid()
  {
    return IList.prototype.GetGuid.call(this);
  }

  /**
   * Copies a live source into this object through its root base.
   * @adapted explicit root delegation because the Carbon base is outside the JavaScript superclass chain
   * @delegates IList#Copy
   * @param {object} source A live object of this object's class.
   * @param {object} [options] Graph copy row mask.
   * @returns {?object} This object, or null when copying fails.
   */
  Copy(source, options)
  {
    return IList.prototype.Copy.call(this, source, options);
  }

  /**
   * Creates a copy through this object's root base.
   * @adapted explicit root delegation because the Carbon base is outside the JavaScript superclass chain
   * @delegates IList#Clone
   * @param {object} [options] Graph copy row mask.
   * @returns {?object} A new object of this object's class, or null when copying fails.
   */
  Clone(options)
  {
    return IList.prototype.Clone.call(this, options);
  }

  /**
   * Creates a copy of the supplied live source through the root base.
   * @adapted explicit static root delegation because the Carbon base is outside the JavaScript superclass chain
   * @param {object} source The live source; its class determines the new object.
   * @param {object} [options] Graph copy row mask.
   * @returns {?object} A new object of the source's class, or null when copying fails.
   */
  static clone(source, options)
  {
    return IList.clone(source, options);
  }

  /**
   * Tells this object about selected member changes through its explicit root base.
   * @delegates IList#OnModified
   * @adapted JavaScript declares the secondary root's notification door explicitly.
   * @param {string|string[]} [keys] Explicit keys, or all declared NOTIFY members.
   * @param {object} [options] Passed unchanged.
   * @returns {*} The root notification result.
   */
  OnModified(keys, options)
  {
    return IList.prototype.OnModified.call(this, keys, options);
  }

  /**
   * Returns this object's values through its root interface.
   * @delegates IList#GetValues
   * @param {object} [options] The values options.
   * @returns {object} The values.
   */
  GetValues(options)
  {
    return IList.prototype.GetValues.call(this, options);
  }

  /**
   * Writes values through this object's root interface.
   * @delegates IList#SetValues
   * @param {?object} values Plain values.
   * @param {object} [options] The values options.
   * @returns {boolean} True when a member of any object changed, else false.
   */
  SetValues(values, options)
  {
    return IList.prototype.SetValues.call(this, values, options);
  }

  /**
   * Visits this object and its declared children through its root interface.
   * @delegates IList#Traverse
   * @param {Function} visit The visit callback.
   * @param {object} [options] The traversal options.
   * @returns {number} The number of objects visited.
   */
  Traverse(visit, options)
  {
    return IList.prototype.Traverse.call(this, visit, options);
  }

  /**
   * `ClassType()`: the class's Blue type information, from the class-info
   * store (`ClassInfo.exposeToBlue`), as Carbon's `ClassType_()` returns the
   * `Be::ClassInfo` its exposure macros built.
   *
   * @carbon
   * @adapted Carbon's is generated per class by `EXPOSE_TO_BLUE`; one body
   *   serves every class here, keyed by the object's constructor.
   * @returns {ClassInfo} The concrete class's information.
   * @delegates IList#ClassType
   */
  ClassType()
  {
    return IList.prototype.ClassType.call(this);
  }

  /**
   * `QueryInterface( riid, ppv, options )`: `RootQIImpl` forwards to
   * `BeClasses->QueryThisInterface( this, riid, ppv, ClassType_(), options )`
   * (BlueClass.h:38-40), and so does this.
   *
   * @carbon
   * @adapted the object or null is the return value in place of Carbon's
   *   out-pointer and bool, and the class itself stands for `ClassType_()`, as
   *   `BlueClasses.QueryThisInterface` takes it.
   * @param {Function} riid Requested interface identity.
   * @param {number} [options=0] `BLUEQIOPT` flags; `BEQI_SILENT` suppresses the miss log.
   * @returns {object|null} The object, or null.
   * @delegates IList#QueryInterface
   */
  QueryInterface(riid, options = 0)
  {
    return IList.prototype.QueryInterface.call(this, riid, options);
  }

  /**
   * `Lock()`: `RootRefLock` adds a reference (BlueClass.h:85-89).
   *
   * @carbon
   * @notImplemented no reference count: a holder claims an item where it takes it (ICjsGraphRoot#Lock).
   * @returns {void}
   * @delegates IList#Lock
   */
  Lock()
  {
    return IList.prototype.Lock.call(this);
  }

  /**
   * `Unlock()`: `RootRefLock` releases a reference and deletes the object at
   * zero (BlueClass.h:91-98).
   *
   * @carbon
   * @notImplemented no reference count: a holder hands an item to the desMan where it lets it go (ICjsGraphRoot#Unlock).
   * @returns {void}
   * @delegates IList#Unlock
   */
  Unlock()
  {
    return IList.prototype.Unlock.call(this);
  }

  /**
   * `GetFlags()`: the reference-lock flags (BlueClass.h:100-103).
   *
   * @carbon
   * @notSupported the flags belong to the reference count, which garbage
   *   collection replaces.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IList#GetFlags
   */
  GetFlags()
  {
    return IList.prototype.GetFlags.call(this);
  }

  /**
   * `GetRefCount()` (BlueClass.h:105-108).
   *
   * @carbon
   * @notSupported JavaScript garbage collection decides an object's lifetime
   *   and reports no reference count.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IList#GetRefCount
   */
  GetRefCount()
  {
    return IList.prototype.GetRefCount.call(this);
  }

  /**
   * `GetRootObject()`: the object's base pointer (BlueClass.h:42-45).
   *
   * @carbon
   * @adapted JavaScript has one object identity, without base-pointer offsets.
   * @returns {IRoot} This object.
   * @delegates IList#GetRootObject
   */
  GetRootObject()
  {
    return IList.prototype.GetRootObject.call(this);
  }

  /**
   * `FinalDelete()` (protected): the delayed delete `BlueClasses` runs once a
   * reference count reaches zero (BlueClass.h:146-161).
   *
   * @carbon
   * @notSupported JavaScript garbage collection frees objects; nothing reaches
   *   a zero count to delete.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IList#_FinalDelete
   */
  _FinalDelete()
  {
    return IList.prototype._FinalDelete.call(this);
  }
}

// Array methods create ordinary arrays, never pass a result length as ItemType.
Object.defineProperty(BlueList, Symbol.species, { value: Array });
// Carbon exposes BlueList_Impl as "List" and registers it nowhere: its ExposeToBlue fills a ClassInfo with IRoot, the list,
// IList and ICopierCustomAssignment (BlueListUtil.h:236-242), and no BLUE_REGISTER_* names it. Its rows are left out:
// __repr__ is a Python object hook, and DebugExpand, DebugCollapse and debugItems keep a Python list of wrapped items
// (:403-430). Its lifetime follows its define's native base list.
be.define({
  name: "List",
  skipRegistration: true,
  inherit: [ IList, ICopierCustomAssignment ],
  interfaces: [ IList, ICopierCustomAssignment ],
  members: []
})(BlueList);
