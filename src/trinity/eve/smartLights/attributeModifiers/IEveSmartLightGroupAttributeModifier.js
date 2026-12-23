// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/IEveSmartLightGroupAttributeModifier.h
import { exposure as be } from "#be";
import { IRoot } from "#blue";


/** Stateless smart-light modifier contract (IEveSmartLightGroupAttributeModifier.h:8-17). */
@be.interface({
  name: "IEveSmartLightGroupAttributeModifier",
  inherit: [ IRoot ]
})
export class IEveSmartLightGroupAttributeModifier extends IRoot
{

  /**
   * Updates modifier state for the current smart-light group activation.
   *
   * @abstract
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused by this abstract declaration.
   * @param {EveChildUpdateParams} _params The child update parameters; unused by this abstract declaration.
   * @param {number} _activationMultiplier The parent activation multiplier; unused by this abstract declaration.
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
   * @param {vec3} _attribute The attribute value to modify; unused by this abstract declaration.
   * @param {PlacementDataWithIdentifier} _placement The placement; unused by this abstract declaration.
   * @param {vec3} _entityPosition The entity position; unused by this abstract declaration.
   * @param {vec3} _entityDirection The entity direction; unused by this abstract declaration.
   * @param {number} _modifierStrength The modifier strength; unused by this abstract declaration.
   */
  @be.abstract
  ProcessAttributeModifier(_attribute, _placement, _entityPosition, _entityDirection, _modifierStrength)
  {
  }

  /**
   * Accepts an optional controller variable; Carbon leaves this hook empty (IEveSmartLightGroupAttributeModifier.h:15).
   *
   * @implemented
   * @carbon
   * @param {string} _name The controller variable name; unused by this empty hook.
   * @param {number} _value The controller variable value; unused by this empty hook.
   */

  SetControllerVariable(_name, _value)
  {
  }

  /**
   * Accepts optional inherited colour properties; Carbon leaves this hook empty (IEveSmartLightGroupAttributeModifier.h:16).
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>} _colorSet The inherited faction colour set; unused by this empty hook.
   */

  SetInheritProperties(_colorSet)
  {
  }

}
