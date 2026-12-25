// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightAttributeModifierBucket.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { BeClasses } from "#exposure/registry";
import { IInitialize, INotify, BlueList } from "#blue";
import { EveSmartLightBaseAttributeModifier } from "./EveSmartLightBaseAttributeModifier.js";
import { IEveSmartLightGroupAttributeModifier } from "./IEveSmartLightGroupAttributeModifier.js";

/** EveSmartLightAttributeModifierBucket (eve/smartLights/attributeModifiers) - generated from schema shapeHash cade668b.... */
@be.define({
  name: "EveSmartLightAttributeModifierBucket",
  // EveSmartLightAttributeModifierBucket.h:12-14: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightBaseAttributeModifier, IEveSmartLightGroupAttributeModifier ],
  // EveSmartLightAttributeModifierBucket_Blue.cpp:11-29, in Carbon's order.
  interfaces: [ IEveSmartLightGroupAttributeModifier, EveSmartLightBaseAttributeModifier, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "attributeModifiers", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "attributeMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "active", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "startsActive", be.READWRITE | be.PERSIST ],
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
    startsActive: {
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
  icon: "bucket",
  iconColor: [ 112, 192, 29 ]
})
export class EveSmartLightAttributeModifierBucket extends EveSmartLightBaseAttributeModifier
{

  /** m_attributeModifiers (PIEveSmartLightGroupAttributeModifierVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveSmartLightGroupAttributeModifier")
  attributeModifiers = new BlueList();

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "bucket";

  /**
   * Keeps the interface's empty optional controller hook (IEveSmartLightGroupAttributeModifier.h:15).
   *
   * @implemented
   * @delegates IEveSmartLightGroupAttributeModifier#SetControllerVariable
   * @carbon
   * @param {string} name
   * @param {number} value
   * @returns {void}
   */
  SetControllerVariable(name, value)
  {
    return IEveSmartLightGroupAttributeModifier.prototype.SetControllerVariable.call(this, name, value);
  }

  /**
   * Toggles the bucket, resetting the children only on an actual state change
   * (EveSmartLightAttributeModifierBucket.cpp:13-21).
   *
   * @implemented
   * @carbon
   * @param {boolean} isActive The activation state to apply.
   */
  SetActive(isActive)
  {
    this._isChangingActivation = isActive !== this.active;
    if (this._isChangingActivation)
    {
      this.ResetPlayTime(isActive);
    }
    this.active = isActive;
  }

  /**
   * Bucket override: resetting play time cascades to the children instead of
   * touching the bucket's own timers
   * (EveSmartLightAttributeModifierBucket.cpp:23-26).
   *
   * @implemented
   * @carbon
   * @param {boolean} active The activation state handed to the children.
   */
  ResetPlayTime(active)
  {
    this.ResetChildren(active);
  }

  /**
   * Fans the inherited color set out to the child modifiers (EveSmartLightAttributeModifierBucket.cpp:28-34).
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>} colorSet The inherited faction colour set.
   */
  SetInheritProperties(colorSet)
  {
    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.SetInheritProperties(colorSet);
    }
  }

  /**
   * Advances the bucket's crossfade, then updates the children with the
   * compounded multiplier (EveSmartLightAttributeModifierBucket.cpp:36-45).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frame delta and is passed to the children.
   * @param {EveChildUpdateParams} params Passed to the children.
   * @param {number} activationMultiplier The parent activation multiplier.
   */
  UpdateSyncronous(updateContext, params, activationMultiplier)
  {
    this.UpdateActivationStrength(activationMultiplier, updateContext.GetDeltaT());
    const childMultiplier = activationMultiplier * this.finalAttributeMultiplier;

    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.UpdateSyncronous(updateContext, params, childMultiplier);
    }
  }

  /**
   * Runs the child modifiers with the bucket's per-placement activation
   * strength folded in (EveSmartLightAttributeModifierBucket.cpp:47-55).
   *
   * @implemented
   * @carbon
   * @param {vec3} attribute The attribute value the children modify.
   * @param {PlacementDataWithIdentifier} placement The placement being processed.
   * @param {vec3} entityPosition The entity position, passed to the children.
   * @param {vec3} entityDirection The entity direction, passed to the children.
   * @param {number} modifierStrength The strength multiplied into the bucket's activation strength.
   */
  ProcessAttributeModifier(attribute, placement, entityPosition, entityDirection, modifierStrength)
  {
    const activationStrength = this.GetActivationStrength(placement) * modifierStrength;

    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.ProcessAttributeModifier(attribute, placement, entityPosition, entityDirection, activationStrength);
    }
  }

  /**
   * Resets children that cast to EveSmartLightBaseAttributeModifier; a child becomes
   * active only when the parent request and bucket state agree
   * (EveSmartLightAttributeModifierBucket.cpp:57-67).
   *
   * @implemented
   * @carbon
   * @param {boolean} [parentActive=true] The parent's activation request.
   */
  ResetChildren(parentActive = true)
  {
    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      const attributeMod = BeClasses.DynamicCast(attributeModifier, EveSmartLightBaseAttributeModifier);
      if (attributeMod)
      {
        const isActive = parentActive && this.active;
        attributeMod.ResetPlayTime(isActive);
      }
    }
  }

}
