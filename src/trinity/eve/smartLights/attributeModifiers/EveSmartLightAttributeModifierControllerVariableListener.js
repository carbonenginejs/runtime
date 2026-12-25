// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightAttributeModifierControllerVariableListener.h
import { exposure as be } from "#be";
import { IsMatch } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { INotify } from "#blue";
import { EveSmartLightBaseAttributeModifier } from "./EveSmartLightBaseAttributeModifier.js";
import { IEveSmartLightGroupAttributeModifier } from "./IEveSmartLightGroupAttributeModifier.js";
import { EveSmartLightAttributeModifierBucket } from "./EveSmartLightAttributeModifierBucket.js";

/** EveSmartLightAttributeModifierControllerVariableListener (eve/smartLights/attributeModifiers) - generated from schema shapeHash 8438774e.... */
@be.define({
  name: "EveSmartLightAttributeModifierControllerVariableListener",
  // EveSmartLightAttributeModifierControllerVariableListener.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightAttributeModifierBucket ],
  // EveSmartLightAttributeModifierControllerVariableListener_Blue.cpp:11-34, in Carbon's order.
  interfaces: [ EveSmartLightAttributeModifierBucket, IEveSmartLightGroupAttributeModifier, EveSmartLightBaseAttributeModifier, IInitialize, INotify ],
  members: [
    [ be.ATTR, "attributeModifiers", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "variableName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "defaultValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "invertReceivedValue", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "attributeMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "active", be.READ ],
    [ be.ATTR, "crossFadeDuration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "crossFadeIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "activationValue", be.READ ],
    [ be.ATTR, "finalAttributeMultiplier", be.READ ],
    // Content compatibility extension, absent from public Carbon; the field is the base's no-op crossFadeCurve.
    [ be.ATTR, "crossFadeCurve", be.READWRITE | be.PERSIST ]
  ],
  ui: {
    activationValue: {
      group: "AttributeModifierBlending"
    },
    crossFadeDuration: {
      group: "AttributeModifierBlending",
      min: 0,
      max: 20
    },
    crossFadeIntensity: {
      group: "AttributeModifierBlending",
      min: 0.1,
      max: 10
    },
    attributeMultiplier: {
      group: "AttributeModifierBlending"
    },
    finalAttributeMultiplier: {
      group: "AttributeModifierBlending"
    },
    active: {
      group: "AttributeModifierBlending"
    }
  }
})
@meta.ui({
  icon: "computer-classic",
  iconColor: [ 112, 192, 29 ]
})
export class EveSmartLightAttributeModifierControllerVariableListener extends EveSmartLightAttributeModifierBucket
{

  /** m_variableName (std::string) [READWRITE, PERSIST] */
  @type.string
  variableName = "";

  /** m_value (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  value = 0;

  /** m_invertReceivedValue (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  invertReceivedValue = false;

  /** m_defaultValue (float) [READWRITE, PERSIST] */
  @type.float32
  defaultValue = 0;

  /**
   * Seeds the listener from its default value before the base crossfade seed
   * (EveSmartLightAttributeModifierControllerVariableListener.cpp:15-21).
   *
   * @implemented
   * @carbon
   * @returns {boolean} The base Initialize result.
   */
  Initialize()
  {
    this.value = this.defaultValue;
    this.startsActive = this.defaultValue > 0.5;
    this.active = this.defaultValue > 0.5;
    return super.Initialize();
  }

  /**
   * Reapplies the activation state when the received value or the inversion
   * flag is edited, then defers to the base active-edit handling
   * (EveSmartLightAttributeModifierControllerVariableListener.cpp:23-39).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "value") || IsMatch(propertyName, "invertReceivedValue")) this._ApplyValue();
    super._OnNotifyMember(propertyName);
    return true;
  }

  /**
   * Receives a controller variable: a name match updates the listener state,
   * and the value always fans out to the child modifiers
   * (EveSmartLightAttributeModifierControllerVariableListener.cpp:41-60).
   *
   * @implemented
   * @carbon
   * @param {string} name The controller variable name, compared against variableName.
   * @param {number} value The value adopted on a name match and handed to the children.
   */
  SetControllerVariable(name, value)
  {
    if (this.variableName === name)
    {
      this.value = Number(value);
      this._ApplyValue();
    }

    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const modifier = this.attributeModifiers[i];
      modifier.SetControllerVariable(name, value);
    }
  }

  /**
   * Shared value-to-activation mapping (cpp:27-35 and cpp:46-53 are identical).
   * Activates the modifier when the value is above 0, or below 1 when the
   * received value is inverted.
   */
  _ApplyValue()
  {
    if (this.invertReceivedValue)
    {
      this.SetActive(this.value < 1);
    }
    else
    {
      this.SetActive(this.value > 0);
    }
  }

}
