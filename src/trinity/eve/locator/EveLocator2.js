import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveLocator2.h
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveLocator2.cpp
import { mat4 } from "#math/mat4";
import { type } from "#schema";


/**
 * Named attachment point on a space object, carrying a full transform matrix
 * rather than decomposed components.
 */
@be.define({
  name: "EveLocator2",
  // EveLocator2.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveLocator2_Blue.cpp:11-15, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "transform", be.READWRITE | be.PERSIST ]
  ]
})
export class EveLocator2 extends IRoot
{
  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_transform (Matrix) [READWRITE, PERSIST] */
  @type.mat4
  transform = mat4.create();

  /**
   * Returns the name consumers select this locator by.
   *
   * @implemented
   * @carbon
   * @returns {string} The locator name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the name consumers select this locator by, coercing the value to a
   * string.
   *
   * @implemented
   * @carbon
   * @param {*} name The new name, converted to a string.
   */
  SetName(name)
  {
    this.name = String(name);
  }

  /**
   * Returns the locator's live transform matrix, not a copy; writes through it
   * change the locator.
   *
   * @implemented
   * @carbon
   * @returns {mat4} The locator's own transform matrix.
   */
  GetTransform()
  {
    return this.transform;
  }

  /**
   * Copies a matrix into the locator's own transform storage.
   *
   * @implemented
   * @carbon
   * @param {mat4} value The matrix to copy.
   */
  SetTransform(value)
  {
    mat4.copy(this.transform, value);
  }
}
