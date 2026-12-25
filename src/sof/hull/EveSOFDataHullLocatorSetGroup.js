// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IEveSOFDataHullLocatorSet } from "./IEveSOFDataHullLocatorSet.js";
import { BlueList } from "#blue";

/** Recursively groups polymorphic locator-set records under one name. */
@be.define({
  name: "EveSOFDataHullLocatorSetGroup",
  // EveSOFData.h:1165-1166: the C++ base list, in Carbon's order.
  inherit: [ IEveSOFDataHullLocatorSet ],
  // EveSOFData_Blue.cpp:805-810, in Carbon's order.
  interfaces: [ IEveSOFDataHullLocatorSet ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "locatorSets", be.READ | be.PERSIST ]
  ]
})
@meta.ui({
  icon: "far-folder-tree"
})
export class EveSOFDataHullLocatorSetGroup extends IEveSOFDataHullLocatorSet
{

  /** m_locatorSets (PIEveSOFDataHullLocatorSetVector) [READ, PERSIST] */
  @type.list("IEveSOFDataHullLocatorSet")
  locatorSets = new BlueList();

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

}
