import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/IEveEffectChildrenOwner.h:9-15

/** Contract for an object that keeps a named list of effect children, as EveEffectRoot2 does. */
@be.interface({
  name: "IEveEffectChildrenOwner",
  inherit: [ IRoot ]
})
export class IEveEffectChildrenOwner extends IRoot
{
  /**
   * Finds an effect child by name.
   *
   * @abstract
   * @param {string} _name The child's name.
   * @returns {object|null} The EveSpaceObjectChild, or null when absent.
   * @carbon
   */
  @be.abstract
  GetEffectChildByName(name)
  {
  }

  /**
   * Adds a child to the effect children list.
   *
   * @abstract
   * @param {object} _child The EveSpaceObjectChild to add.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  AddToEffectChildrenList(child)
  {
  }

  /**
   * Removes a child from the effect children list.
   *
   * @abstract
   * @param {object} _child The EveSpaceObjectChild to remove.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  RemoveFromEffectChildrenList(child)
  {
  }
}
