// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/EveDistributionPlacementGeneratorParentLocators.h
import { exposure as be } from "#be";
import { IsMatch } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IEveDistributionPlacementGenerators } from "./IEveDistributionPlacementGenerators.js";
import { InitialPlacement } from "../attributeModifiers/InitialPlacement.js";
import { PlacementDataWithIdentifier } from "../../PlacementDataWithIdentifier.js";
import { IBlueStructureListNotify } from "#exposure/interfaces/IBlueStructureListNotify";

/**
 * Builds distribution placements from a named locator set on the parent space object.
 * Carbon destructor: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/EveDistributionPlacementGeneratorParentLocators.cpp:14-21.
 * @adapted No _Destructor is needed: this port never replaces the locator-list notifier, so there is no saved notifier to restore.
 */
@be.define({
  name: "EveDistributionPlacementGeneratorParentLocators",
  // EveDistributionPlacementGeneratorParentLocators.h:7-10: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionPlacementGenerators, INotify, IBlueStructureListNotify ],
  // EveDistributionPlacementGeneratorParentLocators_Blue.cpp:9-14, in Carbon's order.
  interfaces: [ IEveDistributionPlacementGenerators, INotify ],
  members: [
    [ be.ATTR, "locatorSetName", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
@meta.ui({
  icon: "person-pregnant"
})
export class EveDistributionPlacementGeneratorParentLocators extends IEveDistributionPlacementGenerators
{

  // Carbon's structure-list notification drives this regeneration state.
  /** @carbon */
  _regenerated = false;

  /** @carbon */
  _requestRegeneration = false;

  /** @carbon */
  _locators = null;

  /** Ours: the parent the locators were read from; another parent, or set name, makes them read again. */
  _parent = null;

  /** @carbon */
  _locatorSetName = null;

  /** m_locatorSetName (BlueSharedString) [READWRITE, PERSIST, NOTIFY] */


  @type.sharedString
  locatorSetName = "damage";

  /**
   * Appends one placement per locator of the parent space object's named locator set, copying position, direction, scale and bone index; appends nothing until an update has resolved that set.
   *
   * @adapted JavaScript has no reference parameters: trackingID is a mutable { value } object.
   * @param placements Caller-owned pool array that is appended to.
   * @param trackingID Mutable counter shared across all generators; each placement consumes one unique id from it.
   * @carbon
   */
  GetInitialPlacements(placements, trackingID)
  {
    this._requestRegeneration = false;
    if (!this._locators)
    {
      return;
    }

    for (let i = 0; i < this._locators.length; i++)
    {
      const locator = this._locators[i];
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
  }

  /**
   * Reports whether a locator set has just been resolved from the parent and the
   * pool therefore needs rebuilding.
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
   * Resolves the named locator set from the space-object parent carried by the
   * update params, re-resolving whenever the parent or the set name changes, and
   * requests regeneration once locators are found.
   *
   * @adapted
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   * @param {EveChildUpdateParams} params Supplies the space-object parent that owns the locator sets.
   * @param {EveBaseDistributionMethod} _owner The owning distribution; unused.
   */
  UpdateSyncronous(_updateContext, params, _owner)
  {
    const parent = params.spaceObjectParent;
    const locatorSetName = String(this.locatorSetName ?? "");
    if (parent !== this._parent || locatorSetName !== this._locatorSetName)
    {
      this._parent = parent;
      this._locatorSetName = locatorSetName;
      this._locators = null;
      this._regenerated = false;
    }

    if (!this._regenerated && parent)
    {
      const locators = parent.GetLocatorsForSet(locatorSetName);
      this._locators = locators;
      if (locators)
      {
        this._regenerated = true;
        this._requestRegeneration = true;
      }
    }
  }

  /**
   * Invalidates the resolved locator set after an authored change so the next
   * update re-reads it.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "locatorSetName")) this._regenerated = false;
    return true;
  }

  /**
   * Invalidates the resolved locator set so the next update re-reads it from the
   * parent.
   *
   * @adapted JavaScript retains explicit invalidation state in place of native
   *   structure-list notifier ownership.
   * @carbon
   * @param {number} _event The structure-list event; unused.
   * @param {*} _item The record concerned; unused.
   * @param {number} _index The index acted on; unused.
   * @param {BlueStructureList} _list The list that changed; unused.
   */
  OnStructureListModified(_event, _item, _index, _list)
  {
    this._regenerated = false;
  }

}

// Exact native Blue exposure: only these identities participate in loading.
