import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataGenericString } from "../generic/EveSOFDataGenericString.js";

/** Defines faction visibility-group membership and object-visibility policy. */
@be.define({
  name: "EveSOFDataFactionVisibilityGroupSet",
  // EveSOFData.h:1643-1644: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:406-409, in Carbon's order.
  members: [
    [ be.ATTR, "visibilityGroups", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataFactionVisibilityGroupSet extends IRoot
{

  /** m_visibilityGroups (PEveSOFDataGenericStringVector) [READ, PERSIST] */
  @type.list("EveSOFDataGenericString")
  visibilityGroups = new BlueList();

  /**
   * Accepts a SOF object record and tests its visibilityGroup through this set's
   * normalization rules.
   *
   * @param {object} value A SOF object record carrying a `visibilityGroup`.
   * @returns {boolean} True when this set holds the object's group; false for a missing or non-object value.
   */
  IsObjectVisible(value)
  {
    if (!value || typeof value !== "object") return false;
    return this.Has(value.visibilityGroup);
  }

  /**
   * Normalizes an empty group to PRIMARY and matches case-insensitively against
   * string or wrapped-string entries.
   *
   * @param {string} visibilityGroup The group's name; empty means PRIMARY.
   * @returns {boolean} True when the set holds the group; false when it does not or the name is not a string.
   */
  Has(visibilityGroup)
  {
    if (typeof visibilityGroup !== "string") return false;
    const normalized = visibilityGroup ? visibilityGroup.toUpperCase() : "PRIMARY";
    return this.visibilityGroups.some(value =>
    {
      const group = typeof value === "string" ? value : value.str;
      return typeof group === "string" && group.toUpperCase() === normalized;
    });
  }

}
