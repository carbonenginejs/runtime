// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/EveDistributionPlacementGeneratorLocators.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IEveDistributionPlacementGenerators } from "./IEveDistributionPlacementGenerators.js";
import { InitialPlacement } from "../attributeModifiers/InitialPlacement.js";
import { PlacementDataWithIdentifier } from "../../PlacementDataWithIdentifier.js";
import { IBlueStructureListNotify } from "#exposure/interfaces/IBlueStructureListNotify";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { Locator } from "../../locator/Locator.js";

/** Builds distribution placements from an authored locator list and requests regeneration when that list changes. */
@be.define({
  name: "EveDistributionPlacementGeneratorLocators",
  // EveDistributionPlacementGeneratorLocators.h:11-13: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionPlacementGenerators, IBlueStructureListNotify ],
  // EveDistributionPlacementGeneratorLocators_Blue.cpp:10-14, in Carbon's order.
  interfaces: [ IEveDistributionPlacementGenerators ],
  members: [
    [ be.ATTR, "locators", be.READ | be.PERSIST ]
  ]
})
@meta.ui({
  icon: "folder-tree"
})
export class EveDistributionPlacementGeneratorLocators extends IEveDistributionPlacementGenerators
{

  /** @carbon */
  _requestRegeneration = false;

  /** m_locators (PLocatorStructureList) [READ, PERSIST] */
  @type.structList("Locator")
  locators = new BlueStructureList(Locator);

  /**
   * EveDistributionPlacementGeneratorLocators.cpp:15-22: the generator observes its locator list.
   */
  constructor()
  {
    super();
    this.locators.SetNotify(this);
  }

  /**
   * Flags the pool as stale when the authored locator list changes.
   *
   * @implemented
   * @carbon
   * @param {number} _event The structure-list event; unused.
   * @param {*} _item The record concerned; unused.
   * @param {number} _index The index acted on; unused.
   * @param {BlueStructureList} _list The list that changed; unused.
   */
  OnStructureListModified(_event, _item, _index, _list)
  {
    this._requestRegeneration = true;
  }

  /**
   * Appends one placement per authored locator, copying its position, direction, scale and bone index, and clears the regeneration request.
   *
   * @adapted JavaScript has no reference parameters: trackingID is a mutable { value } object.
   * @param placements Caller-owned pool array that is appended to.
   * @param trackingID Mutable counter shared across all generators; each placement consumes one unique id from it.
   * @carbon
   */
  GetInitialPlacements(placements, trackingID)
  {
    for (let i = 0; i < this.locators.length; i++)
    {
      const locator = this.locators[i];
      const data = new PlacementDataWithIdentifier();
      data.initialTranslation.set(locator.position);
      data.initialRotation.set(locator.direction);
      data.initialScale.set(locator.scale);
      data.boneIndex = locator.boneIndex;
      data.uniqueID = trackingID.value++;

      const placement = new InitialPlacement();
      placement.placement = data;
      placement.timeOutDuration = 0;
      placements.push(placement);
    }
    this._requestRegeneration = false;
  }

  /**
   * Reports whether the locator list changed since the pool was last generated.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the pool needs regenerating.
   */
  IsRequestingRegeneration()
  {
    return this._requestRegeneration;
  }

  /**
   * No per-frame work; this generator only reacts to locator list changes.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   * @param {EveBaseDistributionMethod} _owner The owning distribution; unused.
   */
  UpdateSyncronous(_updateContext, _params, _owner)
  {
  }

}
