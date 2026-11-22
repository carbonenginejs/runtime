import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataHullBoosterItem } from "./EveSOFDataHullBoosterItem.js";

/** Groups booster placements and records whether boosters and their trails remain active. */
@be.define({
  name: "EveSOFDataHullBooster",
  // EveSOFData.h:1077-1078: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "items", be.READ | be.PERSIST ],
    [ be.ATTR, "alwaysOn", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hasTrails", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataHullBooster extends IRoot
{

  /** m_items (PEveSOFDataHullBoosterItemVector) [READ, PERSIST] */

  @type.list("EveSOFDataHullBoosterItem")
  items = new BlueList(EveSOFDataHullBoosterItem, { className: "EveSOFDataHullBoosterItem" });

  /** m_alwaysOn (bool) [READWRITE, PERSIST] */

  @type.boolean
  alwaysOn = false;

  /** m_hasTrails (bool) [READWRITE, PERSIST] */

  @type.boolean
  hasTrails = true;

}
