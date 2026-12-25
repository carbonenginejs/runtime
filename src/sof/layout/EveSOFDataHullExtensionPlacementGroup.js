
import { exposure as be } from "#be";
import { IEveSOFDataHullExtensionPlacement } from "./IEveSOFDataHullExtensionPlacement.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataDistributionDepletionCounter } from "./EveSOFDataDistributionDepletionCounter.js";
import { IEveSOFDataHullExtensionPlacementDistribution } from "./IEveSOFDataHullExtensionPlacementDistribution.js";

/** Groups enabled nested placements with group-level conditions and depletion counters. */
@be.define({
  name: "EveSOFDataHullExtensionPlacementGroup",
  // EveSOFData.h:2088-2089: the C++ base list, in Carbon's order.
  inherit: [ IEveSOFDataHullExtensionPlacement ],
  // EveSOFData_Blue2.cpp:286-293, in Carbon's order.
  interfaces: [ IEveSOFDataHullExtensionPlacement ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "placements", be.READ | be.PERSIST ],
    [ be.ATTR, "distributionConditions", be.READ | be.PERSIST ],
    [ be.ATTR, "depletionCounters", be.READ | be.PERSIST ]
  ]
})
@meta.ui({
  icon: "far-folder-tree"
})
export class EveSOFDataHullExtensionPlacementGroup extends IEveSOFDataHullExtensionPlacement
{

  /** m_placements (PIEveSOFDataHullExtensionPlacementVector) [READ, PERSIST] */
  @type.list("IEveSOFDataHullExtensionPlacement")
  placements = new BlueList();

  /** m_distributionConditions (PIEveSOFDataHullExtensionPlacementDistributionVector) [READ, PERSIST] */
  @type.list("IEveSOFDataHullExtensionPlacementDistribution")
  distributionConditions = new BlueList();

  /** m_depletionCounters (PEveSOFDataDistributionDepletionCounterVector) [READ, PERSIST] */
  @type.list("EveSOFDataDistributionDepletionCounter")
  depletionCounters = new BlueList();

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

}
