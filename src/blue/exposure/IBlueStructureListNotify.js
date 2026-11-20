// Source: blueexposure/include/IBlueStructureList.h:126-137
import { meta } from "#schema";
import { exposure as be } from "#be";

/**
 * `IBlueStructureListNotify` - the single observer a structure list tells about its changes. Carbon's owners
 * (EveBannerSet, EveChildInstanceContainer, EveDistributionPlacementGeneratorLocators) implement it to rebuild
 * what they derive from the records.
 *
 * Carbon declares it as a plain struct with no Blue interface, so it is registered as ours with a `@carbon` tag.
 *
 * Carbon: IBlueStructureListNotify (blueexposure/include/IBlueStructureList.h:126-137)
 *
 * @carbon
 */
export class IBlueStructureListNotify
{
  /** Carbon's `IBlueStructureListNotify::Event`, in Carbon's order. */
  static Event = Object.freeze({
    BLUE_STRUCTURE_LIST_INSERTED: 0,
    BLUE_STRUCTURE_LIST_REMOVED: 1,
    BLUE_STRUCTURE_LIST_CLEARED: 2,
    BLUE_STRUCTURE_LIST_ITEM_CHANGED: 3
  });

  /**
   * The list changed.
   *
   * @abstract
   * @param {number} _event An `IBlueStructureListNotify.Event` value.
   * @param {object|null} _item The record concerned: the caller's record for an insertion, the removed record for a
   *   removal, the stored record for an edit, null for a clear.
   * @param {number} _index The index acted on; 0 for a clear.
   * @param {import("./IBlueStructureList.js").IBlueStructureList} _list The list that changed.
   * @returns {void}
   * @carbon
   */
  OnStructureListModified(_event, _item, _index, _list) {}
}

meta.decorateMethod(IBlueStructureListNotify, "OnStructureListModified", be.abstract);

meta.interface("IBlueStructureListNotify")(IBlueStructureListNotify);
