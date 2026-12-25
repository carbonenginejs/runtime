import { BlueList } from "#blue";

import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightBaseGroup.h
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { IEveSmartLightGroup } from "./IEveSmartLightGroup.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
// Registers trinity.SOFDataFactionColorChooser.ColorType, the chooser a row names.
import "#consts/graphics/trinityEnums";
import { color } from "#math/color";
import { vec4 } from "#math/vec4";
import { resolveFactionColor } from "../resolveFactionColor.js";
import { BLUELISTEVENT } from "#consts/blue";
import { IEveSmartLightGroupAttributeModifier } from "./attributeModifiers/IEveSmartLightGroupAttributeModifier.js";

/**
 * Faction-color resolution of EveSmartLightBaseGroup::GetGroupColor
 * (EveSmartLightBaseGroup.cpp:43-53), shared with the classes that still hold
 * EveSmartLightBaseGroup as a second base (EveSmartLightMesh):
 * the selected faction color when enabled and in range, otherwise the custom
 * color. Carbon's bound is SOFDataFactionColorChooser::TYPE_MAX; the inherited
 * colour set is Carbon's array, so its length is the bound. The resolved value
 * is copied into caller-owned storage.
 * @param {Float32Array} customColor
 * @param {boolean} useFactionColor
 * @param {number} factionColor
 * @param {Array|Object|null} parentColorSet
 * @param {Float32Array} out
 * @returns {Float32Array}
 */
export function resolveGroupColor(customColor, useFactionColor, factionColor, parentColorSet, out)
{
  return resolveFactionColor(out, customColor, useFactionColor, factionColor, parentColorSet);
}

/**
 * The faction-colour resolution and attribute-modifier surface every smart-light
 * group shares. ColorShareGroup, PointLight, SpotLight and Quad reach it through
 * `extends`; EveSmartLightMesh still holds it as a second base and declares its
 * fields and methods itself.
 */
@be.define({
  name: "EveSmartLightBaseGroup",
  // EveSmartLightBaseGroup.h:11-13: the C++ base list, in Carbon's order.
  inherit: [ IEveSmartLightGroup, IListNotify ],
  // EveSmartLightBaseGroup_Blue.cpp:10-20, in Carbon's order.
  interfaces: [ IEveSmartLightGroup, IListNotify ],
  members: [
    [ be.ATTR, "useFactionColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "factionColor", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.ATTR, "customColor", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "activeColor" ],
    [ be.ATTR, "attributeModifiers", be.READ | be.PERSIST ]
  ]
})
@meta.ui({
  deprecated: true
})
export class EveSmartLightBaseGroup extends IEveSmartLightGroup
{

  /**
   * m_selectedColor (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightBaseGroup_Blue.cpp:16); chooser EveSOFDataFactionColorSetTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:10).
   */
  @type.int32
  @meta.ui({
    group: "ColorSettings"
  })
  factionColor = -1;

  /** m_useFactionColor (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "ColorSettings"
  })
  useFactionColor = false;

  /** m_attributeModifiers (PIEveSmartLightGroupAttributeModifierVector) [READ, PERSIST] */
  @type.list("IEveSmartLightGroupAttributeModifier")
  attributeModifiers = new BlueList();

  /** m_color (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "ColorSettings",
    srgb: false
  })
  customColor = color.createLinear();

  /**
   * m_parentColorSet (const Color*) - inherited faction color set, never persisted.
   *
   * @carbon
   */
  _parentColorSet = null;

  /** Caller-owned faction-colour result; never aliases the SOF model. */
  _resolvedGroupColor = color.createLinear();

  /**
   * Carbon EveSmartLightBaseGroup constructor (cpp:13).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.attributeModifiers.SetNotify(this);
  }

  /**
   * The colour being used: Carbon's MAP_PROPERTY_READONLY "activeColor" over
   * GetGroupColor (EveSmartLightBaseGroup_Blue.cpp:18), so each group
   * subclass's own GetGroupColor answers it.
   *
   * @returns {vec4} The group colour.
   */
  @type.color
  @meta.ui({
    group: "ColorSettings",
    srgb: false
  })
  get activeColor()
  {
    return this.GetGroupColor();
  }

  /**
   * Faction-aware group color (EveSmartLightBaseGroup.cpp:43-53).
   *
   * @implemented
   * @carbon
   * @returns {vec4} The resolved colour, in this group's own storage.
   */
  GetGroupColor()
  {
    return resolveGroupColor(
      this.customColor,
      this.useFactionColor,
      this.factionColor,
      this._parentColorSet,
      this._resolvedGroupColor
    );
  }

  /**
   * Stores the inherited faction color set and fans it out to the attribute
   * modifiers (EveSmartLightBaseGroup.cpp:30-41).
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>|null} colorSet The inherited faction colour set; null keeps the stored one, but is still passed to the modifiers.
   */
  SetInheritProperties(colorSet)
  {
    if (colorSet)
    {
      this._parentColorSet = colorSet;
    }

    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.SetInheritProperties(colorSet);
    }
  }

  /**
   * Overwrites the custom color (EveSmartLightBaseGroup.cpp:55-58).
   *
   * @implemented
   * @carbon
   * @param {vec4} color The colour copied into customColor.
   */
  SetColor(color)
  {
    vec4.copy(this.customColor, color);
  }

  /**
   * Fans a controller variable out to the attribute modifiers (EveSmartLightBaseGroup.cpp:60-66).
   *
   * @implemented
   * @carbon
   * @param {string} name The controller variable name.
   * @param {number} value The value handed to every attribute modifier.
   */
  SetControllerVariable(name, value)
  {
    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.SetControllerVariable(name, value);
    }
  }

  /**
   * Newly inserted attribute modifiers inherit the parent color set
   * (EveSmartLightBaseGroup.cpp:16-28).
   *
   * @implemented
   * @carbon
   * @param {number} event The list event; only an exact BELIST_INSERTED is handled.
   * @param {number} _key The index of the changed entry; unused.
   * @param {number} _key2 The second index of a swap or move; unused.
   * @param {*} value The inserted attribute modifier.
   * @param {BlueList} list The list that changed; only the attribute modifier list is handled.
   */
  OnListModified(event, _key, _key2, value, list)
  {
    if (
      list === this.attributeModifiers &&
      Number(event) === BLUELISTEVENT.BELIST_INSERTED &&
      this._parentColorSet &&
      value
    )
    {
      value.SetInheritProperties(this._parentColorSet);
    }
  }

}

// EveSmartLightBaseGroup_Blue.cpp: native exposure; unported contracts: IEveSmartLightGroup.
