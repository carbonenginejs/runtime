import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataParameter } from "../shared/EveSOFDataParameter.js";

/** Stores named faction hull-area parameters and provides case-insensitive lookup. */
@be.define({
  name: "EveSOFDataFactionHullArea",
  // EveSOFData.h:1717-1718: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:43-47, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataFactionHullArea extends IRoot
{

  /** m_parameters (PEveSOFDataParameterVector) [READ, PERSIST] */
  @type.list("EveSOFDataParameter")
  parameters = new BlueList();

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /**
   * Performs a case-insensitive search for a nonempty parameter name and returns
   * the matching record or null.
   *
   * @param {string} name The parameter's name.
   * @returns {EveSOFDataParameter|null} The first parameter of that name, or null for none or an empty name.
   */
  FindParameter(name)
  {
    const normalized = String(name ?? "").toUpperCase();
    if (!normalized) return null;
    return this.parameters.find(value =>
      String(value.name ?? "").toUpperCase() === normalized
    ) ?? null;
  }

}
