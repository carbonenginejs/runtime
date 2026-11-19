import { IRoot } from "./IRoot.js";
// Source: blueexposure/include/IList.h:16-35,69-165
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Native IRoot-derived typed object-list contract, represented as a plain JS interface. */
export class IList extends IRoot
{
  /**
   * @abstract
   * @returns {number} The number of items.
   * @carbon
   */
  GetSize() {}

  /**
   * Writes the list's type, operation and observer information.
   *
   * @abstract
   * @param {object} _info Caller-owned output record.
   * @returns {void}
   * @carbon
   */
  GetInfo(_info) {}

  /**
   * Inserts a correctly typed item; key -1 appends it.
   *
   * @abstract
   * @param {number} _key Insertion index or -1.
   * @param {object} _value Non-null item exposing the declared element interface.
   * @returns {boolean} Whether the insertion succeeded.
   * @carbon
   */
  Insert(_key, _value) {}

  /**
   * Removes one item, or all items when key is -1.
   *
   * @abstract
   * @param {number} _key Item index or -1.
   * @returns {boolean} Whether removal succeeded.
   * @carbon
   */
  Remove(_key) {}

  /**
   * Appends a correctly typed item.
   *
   * @abstract
   * @param {object} _value Non-null item exposing the declared element interface.
   * @returns {boolean} Whether insertion succeeded.
   * @carbon
   */
  Append(_value) {}

  /**
   * Returns one item or null for an invalid index.
   *
   * @abstract
   * @param {number} _key Item index.
   * @returns {object|null} The item.
   * @carbon
   */
  GetAt(_key) {}

  /**
   * Finds an item by identity, beginning at the supplied index.
   *
   * @abstract
   * @param {object} _value Item to find.
   * @param {number} [_keyFrom=0] First index to examine.
   * @returns {number} Its index or -1.
   * @carbon
   */
  FindKey(_value, _keyFrom = 0) {}

  /**
   * Swaps two items.
   *
   * @abstract
   * @param {number} _key1 First index.
   * @param {number} _key2 Second index.
   * @returns {boolean} Whether the swap succeeded.
   * @carbon
   */
  Swap(_key1, _key2) {}

  /**
   * Sorts using Carbon's context-first boolean less-than comparison.
   *
   * @abstract
   * @param {Function} _compare Called as (context, a, b).
   * @param {*} _context Opaque comparison context.
   * @returns {void}
   * @carbon
   */
  Sort(_compare, _context) {}

  /**
   * Replaces the one observer, or clears it with null.
   *
   * @abstract
   * @param {IListNotify|null} _notify Observer.
   * @returns {void}
   * @carbon
   */
  SetNotify(_notify) {}

  /**
   * Moves an item to another existing index.
   *
   * @abstract
   * @param {number} _from Original index.
   * @param {number} _to Destination index.
   * @returns {boolean} Whether the move succeeded.
   * @carbon
   */
  Move(_from, _to) {}

  /**
   * @abstract
   * @returns {{items: object[]|null, size: number}} Borrowed item storage and its current size.
   * @carbon
   */
  GetAllItems() {}

  /** Native list-operation metadata; the concrete BlueList methods do not enforce these flags. */
  static LISTOPS = Object.freeze({
    LIST_NOINSERT: 0x1,
    LIST_NOREMOVE: 0x2,
    LIST_NOSWAP: 0x4,
    LIST_READONLY: 0x7,
    LIST_FORCELONG: 0xffffffff
  });
}

for (const name of [ "GetSize", "GetInfo", "Insert", "Remove", "Append", "GetAt", "FindKey", "Swap", "Sort", "SetNotify", "Move", "GetAllItems" ])
{
  CjsSchema.decorateMethod(IList, name, meta.abstract);
}
be.interface("IList")(IList);
