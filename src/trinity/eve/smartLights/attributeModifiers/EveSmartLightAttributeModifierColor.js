// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightAttributeModifierColor.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
// Registers trinity.SOFDataFactionColorChooser.ColorType, the chooser a row names.
import "#consts/graphics/trinityEnums";
import { EveSmartLightBaseAttributeModifier } from "./EveSmartLightBaseAttributeModifier.js";
import { IEveSmartLightGroupAttributeModifier } from "./IEveSmartLightGroupAttributeModifier.js";
import { color } from "#math/color";
import { resolveFactionColor } from "../../resolveFactionColor.js";

/** EveSmartLightAttributeModifierColor (eve/smartLights/attributeModifiers) - generated from schema shapeHash 1d22dfd5.... */
@be.define({
  name: "EveSmartLightAttributeModifierColor",
  // EveSmartLightAttributeModifierColor.h:10-12: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightBaseAttributeModifier, IEveSmartLightGroupAttributeModifier ],
  // EveSmartLightAttributeModifierColor_Blue.cpp:11-26, in Carbon's order.
  interfaces: [ IEveSmartLightGroupAttributeModifier ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightnessMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "saturationMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "blendValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useFactionColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "factionColor", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.ATTR, "blendColor", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "activeBlendColor" ],
    // Content compatibility extension, absent from public Carbon; see the no-op field below.
    [ be.ATTR, "activationDelay", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveSmartLightBaseAttributeModifier
})
@meta.ui({
  icon: "paint-roller",
  iconColor: [ 255, 115, 35 ]
})
export class EveSmartLightAttributeModifierColor extends EveSmartLightBaseAttributeModifier
{

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /**
   * m_selectedColor (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightAttributeModifierColor_Blue.cpp:21); chooser EveSOFDataFactionColorSetTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:10).
   */
  @type.int32
  @meta.ui({
    group: "ColorModifications"
  })
  factionColor = -1;

  /** m_blendValue (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "ColorModifications",
    min: 0,
    max: 1
  })
  blendValue = 1;

  /** m_useFactionColor (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "ColorModifications"
  })
  useFactionColor = false;

  /** m_blendColor (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "ColorModifications",
    srgb: false
  })
  blendColor = color.createLinear();

  /** m_brightnessMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  brightnessMultiplier = 1;

  /**
   * Stores a field present in smart-light content but absent from the public Carbon header and exposure block.
   * Its meaning is unknown; this field has no effect.
   *
   * @adapted Persisted float32 compatibility field retained for content reads and writes; not Carbon parity.
   * @type {number}
   */
  @type.float32
  activationDelay = 0;

  /** m_saturationMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  saturationMultiplier = 1;

  /**
   * m_parentColorSet (const Color*) - inherited faction color set, never persisted.
   *
   * @carbon
   */
  _parentColorSet = null;

  /** Caller-owned faction-colour result; never aliases the SOF model. */
  _resolvedGroupColor = color.createLinear();

  /**
   * Keeps the optional controller-variable hook from Carbon's secondary interface.
   * Carbon: IEveSmartLightGroupAttributeModifier::SetControllerVariable (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/IEveSmartLightGroupAttributeModifier.h:15).
   *
   * @implemented
   * @carbon
   * @delegates IEveSmartLightGroupAttributeModifier#SetControllerVariable
   * @param {string} name
   * @param {number} value
   * @returns {void}
   */
  SetControllerVariable(name, value)
  {
    return IEveSmartLightGroupAttributeModifier.prototype.SetControllerVariable.call(this, name, value);
  }

  /**
   * Stores the inherited faction color set (EveSmartLightAttributeModifierColor.cpp:18-24).
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>|null} colorSet The inherited faction colour set; null keeps the stored one.
   */
  SetInheritProperties(colorSet)
  {
    if (colorSet)
    {
      this._parentColorSet = colorSet;
    }
  }

  /**
   * The colour being used: Carbon's MAP_PROPERTY_READONLY "activeBlendColor"
   * over GetGroupColor (EveSmartLightAttributeModifierColor_Blue.cpp:24).
   *
   * @returns {vec4} The blend colour in use.
   */
  @type.color
  @meta.ui({
    group: "ColorModifications",
    srgb: false
  })
  get activeBlendColor()
  {
    return this.GetGroupColor();
  }

  /**
   * Resolves the blend color: the selected faction color when enabled and in
   * range, otherwise the authored blend color
   * (EveSmartLightAttributeModifierColor.cpp:26-36). Carbon's bound is
   * SOFDataFactionColorChooser::TYPE_MAX; the inherited JS color set is
   * exactly that array, so its length is the bound.
   *
   * @implemented
   * @carbon
   * @returns {vec4} The resolved colour, in this modifier's own storage.
   */
  GetGroupColor()
  {
    return resolveFactionColor(
      this._resolvedGroupColor,
      this.blendColor,
      this.useFactionColor,
      this.factionColor,
      this._parentColorSet
    );
  }

  /**
   * Advances the crossfade state machine (EveSmartLightAttributeModifierColor.cpp:38-41).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frame delta.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   * @param {number} activationMultiplier The parent activation multiplier.
   */
  UpdateSyncronous(updateContext, _params, activationMultiplier)
  {
    this.UpdateActivationStrength(activationMultiplier, updateContext.GetDeltaT());
  }

  /**
   * Blends the attribute color toward the group color, applies the
   * activation-scaled saturation and brightness multipliers, and clamps to
   * [0, 1] (EveSmartLightAttributeModifierColor.cpp:43-69). Component math
   * only - no allocation.
   *
   * @implemented
   * @carbon
   * @param {vec3} attribute The colour to modify in place.
   * @param {PlacementDataWithIdentifier} placement The placement whose activation strength is used.
   * @param {vec3} _entityPosition The entity position; unused.
   * @param {vec3} _entityDirection The entity direction; unused.
   * @param {number} modifierStrength The strength multiplied into the activation strength.
   */
  ProcessAttributeModifier(attribute, placement, _entityPosition, _entityDirection, modifierStrength)
  {
    const activationStrength = this.GetActivationStrength(placement) * modifierStrength;

    if (activationStrength <= 0)
    {
      return;
    }

    const activationAdjustedBrightnessMultiplier = 1 + activationStrength * (this.brightnessMultiplier - 1);
    const activationAdjustedBlendValue = activationStrength * this.blendValue;
    const activationAdjustedSaturationMultiplier = 1 + activationStrength * (this.saturationMultiplier - 1);

    const groupColor = this.GetGroupColor();
    let r = attribute[0] + (groupColor[0] - attribute[0]) * activationAdjustedBlendValue;
    let g = attribute[1] + (groupColor[1] - attribute[1]) * activationAdjustedBlendValue;
    let b = attribute[2] + (groupColor[2] - attribute[2]) * activationAdjustedBlendValue;

    if (activationAdjustedSaturationMultiplier !== 1)
    {
      // color intensity
      const i = r * 0.299 + g * 0.587 + b * 0.114;
      const saturation = Math.max(0, activationAdjustedSaturationMultiplier);
      r = i + (r - i) * saturation;
      g = i + (g - i) * saturation;
      b = i + (b - i) * saturation;
    }

    attribute[0] = Math.min(1, Math.max(0, r * activationAdjustedBrightnessMultiplier));
    attribute[1] = Math.min(1, Math.max(0, g * activationAdjustedBrightnessMultiplier));
    attribute[2] = Math.min(1, Math.max(0, b * activationAdjustedBrightnessMultiplier));
  }

}
