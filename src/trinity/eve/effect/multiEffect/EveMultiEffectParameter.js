import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";

// Source: trinity/trinity/Eve/EveMultiEffectParameter.h
// Source: trinity/trinity/Eve/EveMultiEffectParameter.cpp
// Source: trinity/trinity/Eve/EveMultiEffectParameter_Blue.cpp
import { INotify } from "#exposure/interfaces/INotify";
import { type } from "#schema";
import { EveEffectRoot2 } from "../../spaceObject/EveEffectRoot2.js";
import { EveSpaceObject2 } from "../../spaceObject/EveSpaceObject2.js";
import { ParameterType } from "../../../generated/eve/enums.js";
import { IsMatch, blue } from "#blue";

/**
 * One named slot in an EveMultiEffect, holding the object bound to that name
 * together with the object type the effect expects there.
 */
@be.define({
  notOwned: [
    "object"
  ],
  name: "EveMultiEffectParameter",
  // EveMultiEffectParameter.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ INotify ],
  // EveMultiEffectParameter_Blue.cpp:20-26, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "object", be.READWRITE | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "type", be.READWRITE | be.ENUM, "trinity.EveMultiEffectParameter.ParameterType" ],
    [ be.PROP_RO, "isValid" ]
  ]
})
export class EveMultiEffectParameter extends INotify
{
  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveMultiEffectParameter_Blue.cpp:25); chooser EveMultiEffectParameterTypeChooser (trinity/trinity/Eve/EveMultiEffectParameter_Blue.cpp:8). */
  @type.int32
  @type.enum("trinity.EveMultiEffectParameter.ParameterType")
  type = 3;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_object (IRootPtr) [READWRITE, NOTIFY] */
  @type.object.ref("IRoot")
  object = null;

  /** @carbon */
  _owner = null;

  /**
   * Carbon MAP_PROPERTY_READONLY "isValid" over IsValid
   * (EveMultiEffectParameter_Blue.cpp:26): whether the bound object matches
   * the declared parameter type.
   *
   * @implemented
   * @returns {boolean} True when the bound object matches the declared type.
   */
  @type.boolean
  get isValid()
  {
    return this.IsValid();
  }

  /**
   * Binds an object to this slot, or clears it when given nothing.
   *
   * @implemented
   * @carbon
   * @param {*} object The object to bind; null or undefined clears the slot.
   */
  SetParameterObject(object)
  {
    this.object = object ?? null;
  }

  /**
   * Whether the bound object matches the declared parameter type; TYPE_ANYTHING
   * accepts any non-null object, and an unrecognised type accepts none
   * (Carbon's BlueCastPtr to the concrete class).
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the bound object matches the declared type.
   */
  IsValid()
  {
    if (!this.object) return false;
    switch (this.type)
    {
      case EveMultiEffectParameter.ParameterType.TYPE_EVESPACEOBJECT:
        return BeClasses.DynamicCast(this.object, EveSpaceObject2) !== null;
      case EveMultiEffectParameter.ParameterType.TYPE_EVEEFFECTROOT:
        return BeClasses.DynamicCast(this.object, EveEffectRoot2) !== null;
      case EveMultiEffectParameter.ParameterType.TYPE_ANYTHING:
        return true;
      default:
        return false;
    }
  }

  /**
   * Sets the effect rebound when this slot's object changes; passing nothing
   * detaches the slot.
   *
   * @implemented
   * @carbon
   * @param {EveMultiEffect|null} owner The effect to rebind; null or undefined detaches the slot.
   */
  SetOwner(owner)
  {
    this._owner = owner ?? null;
  }

  /**
   * The object bound to this slot, or null.
   *
   * @implemented
   * @carbon
   * @returns {*} The bound object, or null.
   */
  GetParameterObject()
  {
    return this.object;
  }

  /**
   * The name bindings and controllers use to reach this slot.
   *
   * @implemented
   * @carbon
   * @returns {string} The slot name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Rebinds the owning effect after a model update, since the bound object is
   * the slot's only notifying field.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; only "object" triggers the rebind.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "object") && this._owner) this._owner.Rebind();
    return true;
  }

  /** @carbon */
  static ParameterType = ParameterType;

}


// Exact native Blue exposure: only these identities participate in loading.
