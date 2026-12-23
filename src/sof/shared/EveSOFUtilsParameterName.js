import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFUtils.h

/**
 * Parses and remaps Carbon SOF material parameter prefixes.
 *
 * @carbon
 */
@meta.define("EveSOFUtilsParameterName")
export class EveSOFUtilsParameterName
{

  /**
   * Direct copy of the original name (Carbon m_fullname, EveSOFUtils.h:32).
   * @type {string}
   * @carbon
   */
  fullname = "";

  /**
   * Name without the material prefix (Carbon m_shortname, EveSOFUtils.h:34).
   * @type {string}
   * @carbon
   */
  shortname = "";

  /**
   * Original material index, -1 when no prefix matched (Carbon m_materialIdx,
   * EveSOFUtils.h:36; initialised to -1 in the ctor init list, EveSOFUtils.cpp:13).
   * @type {number}
   * @carbon
   */
  materialIdx = -1;

  /**
   * Parses a parameter name against case-insensitive material prefixes,
   * retaining its full name, unprefixed suffix, and matched index.
   *
   * @param {string[]} [prefixes=[]] The material prefixes, tried in order.
   * @param {string} [parameterName=""] The parameter name to parse.
   */
  constructor(prefixes = [], parameterName = "")
  {
    this.fullname = parameterName;
    this.shortname = parameterName;

    for (let index = 0; index < prefixes.length; index++)
    {
      const prefix = prefixes[index];
      if (parameterName.slice(0, prefix.length).toLowerCase() === prefix.toLowerCase())
      {
        this.materialIdx = index;
        this.shortname = parameterName.slice(prefix.length);
        return;
      }
    }
  }

  /**
   * Reports whether construction matched one of the supplied material prefixes (EveSOFUtils.cpp:32-35).
   *
   * @implemented
   * @returns {boolean} True when a prefix matched.
   * @carbon
   */
  IsMaterialIdxValid()
  {
    return this.materialIdx !== -1;
  }

  /**
   * Returns the zero-based matched prefix position, or -1 when none matched (EveSOFUtils.cpp:41-44).
   *
   * @implemented
   * @returns {number} The matched prefix's index, or -1.
   * @carbon
   */
  GetMaterialIdx()
  {
    return this.materialIdx;
  }

  /**
   * Returns the currently qualified material parameter name (EveSOFUtils.cpp:56-59).
   *
   * @implemented
   * @returns {string} The full parameter name, prefix included.
   * @carbon
   */
  GetFullName()
  {
    return this.fullname;
  }

  /**
   * Returns the parameter suffix remaining after its recognized material prefix (EveSOFUtils.cpp:50-53).
   *
   * @implemented
   * @returns {string} The name without its material prefix; the full name when no prefix matched.
   * @carbon
   */
  GetShortName()
  {
    return this.shortname;
  }

  /**
   * When a prefix is recognized, rebuilds the qualified name with the requested
   * generic material prefix and updates the stored index (EveSOFUtils.cpp:65-72).
   *
   * @implemented
   * @param {import("../generic/EveSOFDataGeneric.js").GenericData} genericData The GenericData, whose `materialPrefixes`
   *   supplies the prefix.
   * @param {number} index The new zero-based material prefix index.
   * @carbon
   */
  ChangeMaterialIdx(genericData, index)
  {
    if (this.IsMaterialIdxValid())
    {
      this.fullname = genericData.materialPrefixes[index] + this.shortname;
      this.materialIdx = index;
    }
  }

}
