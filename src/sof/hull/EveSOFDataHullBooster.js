import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataHullBoosterItem } from "./EveSOFDataHullBoosterItem.js";
import { EveSOFDataParameter } from "../shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "../shared/EveSOFDataTexture.js";

/** Groups booster placements and records whether boosters and their trails remain active. */
@be.define({
  name: "EveSOFDataHullBooster",
  // EveSOFData.h:1077-1078: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "alwaysOn", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hasTrails", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "driveName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effectPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "textures", be.READ | be.PERSIST ],
    [ be.ATTR, "items", be.READ | be.PERSIST ]
  ]
})
export class EveSOFDataHullBooster extends IRoot
{

  /** m_items (PEveSOFDataHullBoosterItemVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullBoosterItem")
  items = new BlueList();

  /** m_alwaysOn (bool) [READWRITE, PERSIST] */
  @type.boolean
  alwaysOn = false;

  /** m_hasTrails (bool) [READWRITE, PERSIST] */
  @type.boolean
  hasTrails = true;

  /** m_driveName (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  driveName = "";

  /** m_effectPath (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  effectPath = "";

  /** m_parameters (PEveSOFDataParameterVector) [READ, PERSIST] */
  @type.list("EveSOFDataParameter")
  parameters = new BlueList();

  /** m_textures (PEveSOFDataTextureVector) [READ, PERSIST] */
  @type.list("EveSOFDataTexture")
  textures = new BlueList();

}
