// Source: trinity/trinity/Tr2PyValueBinding.h
// Source: trinity/trinity/Tr2PyValueBinding.cpp
// Source: trinity/trinity/Tr2PyValueBinding_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { INotify } from "#exposure/INotify";
import { ITr2ValueBinding } from "../../curves/ITr2ValueBinding.js";

/**
 * Copies named JavaScript attributes through the portable Python-value adapter.
 *
 * No own teardown hook: Carbon's destructor (Tr2PyValueBinding.cpp:22-29) only drops its Python references
 * (Py_DECREF); the endpoints here are ordinary GC references.
 */
@be.define({
  name: "Tr2PyValueBinding",
  // Tr2PyValueBinding.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ INotify, ITr2ValueBinding ],
  // Tr2PyValueBinding_Blue.cpp:13-45, in Carbon's order.
  interfaces: [ ITr2ValueBinding, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isValid", be.READ ],
    [ be.ATTR, "sourceObject", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "sourceAttribute", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "destinationObject", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "destinationAttribute", be.READWRITE | be.NOTIFY | be.PERSIST ]
  ]
})
export class Tr2PyValueBinding extends INotify
{

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_isValid (bool) [READ] */
  @type.boolean
  isValid = false;

  /** m_sourceObject (PyObject*) [READWRITE, NOTIFY] */
  @type.pyObject
  sourceObject = null;

  /** m_sourceAttribute (std::string) [READWRITE, NOTIFY, PERSIST] */
  @type.string
  sourceAttribute = "";

  /** m_destinationObject (PyObject*) [READWRITE, NOTIFY] */
  @type.pyObject
  destinationObject = null;

  /** m_destinationAttribute (std::string) [READWRITE, NOTIFY, PERSIST] */
  @type.string
  destinationAttribute = "";

  /**
   * Marks the binding valid only when both objects are present and both
   * attribute names are non-empty; no type checking is performed.
   * Native private helper; deliberately does not expose IInitialize.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */

  Initialize()
  {
    this.isValid = (
      this.sourceObject !== null &&
      this.destinationObject !== null &&
      this.sourceAttribute.length !== 0 &&
      this.destinationAttribute.length !== 0
    );
  }

  /**
   * Re-validates the binding after any field change.
   *
   * @implemented
   * @param {string|null} [_value=null] Changed member name.
   * @returns {boolean} True after revalidation.
   * @carbon
   */

  OnModified(_value = null)
  {
    this.Initialize();
    return true;
  }

  /**
   * Assigns the source attribute onto the destination attribute; does nothing
   * when the binding is invalid or the source does not carry the attribute.
   *
   * @adapted Copies JavaScript object attributes in place of Carbon's Python C-API get/set calls.
   * @returns {void}
   * @carbon
   */

  CopyValue()
  {
    if (
      this.isValid &&
      (typeof this.sourceObject === "object" || typeof this.sourceObject === "function") &&
      this.sourceAttribute in this.sourceObject
    )
    {
      this.destinationObject[this.destinationAttribute] = this.sourceObject[this.sourceAttribute];
    }
  }

}

// Carbon's own query table has no exposure chain.
