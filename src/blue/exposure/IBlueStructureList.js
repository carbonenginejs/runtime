import { IRoot } from "./IRoot.js";
// Source: blueexposure/include/IBlueStructureList.h:124,140-156
import { meta } from "#schema";
import { exposure as be } from "#be";

/**
 * `IBlueStructureList` - a list of plain records whose member layout is a table given to the list
 * (`GetStructureDefinition`), as opposed to `IList`, which holds Blue objects.
 *
 * Carbon: IBlueStructureList (blueexposure/include/IBlueStructureList.h:140-156)
 */
export class IBlueStructureList extends IRoot
{
  /**
   * @abstract
   * @returns {import("../../global/blueexposure/BlueStructureDefinition.js").BlueStructureDefinition[]|null} The member table.
   * @carbon
   */
  GetStructureDefinition() {}

  /**
   * @abstract
   * @returns {number} The number of members in the structure definition.
   * @carbon
   */
  GetMemberCount() {}

  /**
   * @abstract
   * @returns {number} The byte size of one native record.
   * @carbon
   */
  GetStructureSize() {}

  /**
   * @abstract
   * @returns {number} The number of records.
   * @carbon
   */
  GetSize() {}

  /**
   * @abstract
   * @returns {object|null} The record the list treats as its default item, or null.
   * @carbon
   */
  GetDefaultValue() {}

  /**
   * @abstract
   * @param {number} _ix Record index.
   * @returns {object} The stored record.
   * @carbon
   */
  GetAt(_ix) {}

  /**
   * @abstract
   * @param {object} _val The record to copy in.
   * @returns {boolean} Whether it was appended.
   * @carbon
   */
  Append(_val) {}

  /**
   * @abstract
   * @param {number} _ix Insertion index.
   * @param {object} _val The record to copy in.
   * @returns {boolean} Whether it was inserted.
   * @carbon
   */
  Insert(_ix, _val) {}

  /**
   * @abstract
   * @param {number} _ix Record index.
   * @returns {boolean} Whether it was removed.
   * @carbon
   */
  Remove(_ix) {}

  /**
   * @abstract
   * @returns {void}
   * @carbon
   */
  Clear() {}

  /**
   * @abstract
   * @param {number} _numItems The new record count.
   * @returns {void}
   * @carbon
   */
  Resize(_numItems) {}

  /**
   * Tells the observer a record was edited in place.
   *
   * @abstract
   * @param {number} _ix Record index.
   * @returns {void}
   * @carbon
   */
  ItemChanged(_ix) {}

  /**
   * Replaces the one observer.
   *
   * @abstract
   * @param {import("./IBlueStructureListNotify.js").IBlueStructureListNotify|null} _notify The observer, or null.
   * @returns {import("./IBlueStructureListNotify.js").IBlueStructureListNotify|null} The previous observer.
   * @carbon
   */
  SetNotify(_notify) {}
}

for (const name of [ "GetStructureDefinition", "GetMemberCount", "GetStructureSize", "GetSize", "GetDefaultValue", "GetAt",
  "Append", "Insert", "Remove", "Clear", "Resize", "ItemChanged", "SetNotify" ])
{
  meta.decorateMethod(IBlueStructureList, name, be.abstract);
}
be.interface("IBlueStructureList")(IBlueStructureList);
