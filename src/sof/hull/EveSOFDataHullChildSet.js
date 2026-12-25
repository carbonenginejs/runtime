import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataHullChildSetItem } from "./EveSOFDataHullChildSetItem.js";

/** Groups child-resource placements under a named visibility identity. */
@be.define({
  name: "EveSOFDataHullChildSet",
  // EveSOFData.h:1217-1218: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:830-835, in Carbon's order.
  members: [
    [ be.PROP_RO, "name" ],
    [ be.ATTR, "visibilityGroup", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "items", be.READ | be.PERSIST ]
  ]
})
export class EveSOFDataHullChildSet extends IRoot
{

  /** m_visibilityGroup (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  @meta.ui({
    widget: "visibilitygroup"
  })
  visibilityGroup = "primary";

  /** m_items (PEveSOFDataHullChildSetItemVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullChildSetItem")
  items = new BlueList();

  /**
   * Carbon MAP_PROPERTY_READONLY "name" over GetName
   * (EveSOFData_Blue.cpp:833): the child set's visibility group. Carbon persists no name for
   * this class; the getter derives it.
   *
   * @implemented
   * @returns {string} The visibility group.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * Uses the child set's visibility group as its externally comparable name.
   *
   * @returns {string} The visibility group.
   * @carbon
   */
  GetName()
  {
    return this.visibilityGroup;
  }

}
