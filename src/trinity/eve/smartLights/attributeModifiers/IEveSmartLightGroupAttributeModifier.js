// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/IEveSmartLightGroupAttributeModifier.h
import { exposure as be } from "#be";
import { EveSmartLightBaseAttributeModifier } from "./EveSmartLightBaseAttributeModifier.js";


/** Required smart-light group attribute-modifier contract. */
@be.interface("IEveSmartLightGroupAttributeModifier")
export class IEveSmartLightGroupAttributeModifier extends EveSmartLightBaseAttributeModifier
{

  /**
   * Updates modifier state for the current smart-light group activation.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  UpdateSyncronous(_updateContext, _params, _activationMultiplier)
  {
  }

  /**
   * Applies this modifier to one smart-light attribute.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  ProcessAttributeModifier(_attribute, _placement, _entityPosition, _entityDirection, _modifierStrength)
  {
  }

  /**
   * Accepts an optional controller variable.
   *
   * @adapted
   * @carbon
   */

  SetControllerVariable(_name, _value)
  {
  }

  /**
   * Accepts optional inherited colour properties.
   *
   * @adapted
   * @carbon
   */

  SetInheritProperties(_colorSet)
  {
  }

}
