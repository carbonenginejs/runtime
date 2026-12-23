// Source: trinity/trinity/Tr2PyValueBinding.h
// Source: trinity/trinity/Tr2PyValueBinding.cpp
// Source: trinity/trinity/Tr2PyValueBinding_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { INotify } from "#exposure/interfaces/INotify";
import { ITr2ValueBinding } from "../../curves/ITr2ValueBinding.js";
/** @import { TriCurveSetTime } from "../../curves/TriCurveSetTime.js" */

/**
 * Copies one named attribute of a source object onto a named attribute of a destination object, each time its curve
 * set copies its bindings. The two objects are any live JavaScript objects the host sets; files hold only the name and
 * the two attribute names. Carbon's ends are Python objects. Files that name Tr2PyValueBinding build this class: it is
 * registered under that name too.
 *
 * Carbon: Tr2PyValueBinding (trinity/trinity/Tr2PyValueBinding.h:12-40)
 *
 * No own teardown hook: Carbon's destructor (Tr2PyValueBinding.cpp:22-29) only drops its Python references, and the
 * two ends are not owned here.
 */
@be.define({
  // m_sourceObject and m_destinationObject (Tr2PyValueBinding.h:32-33): objects the host sets, never authored or
  // persisted; ending the binding leaves them alive.
  notOwned: [
    "sourceObject",
    "destinationObject"
  ],
  name: "CjsJsValueBinding",
  // Shipped files name Carbon's class; they build this one, and the Black and Red writers write Carbon's name.
  replaces: "Tr2PyValueBinding",
  // Tr2PyValueBinding.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ INotify, ITr2ValueBinding ],
  // Tr2PyValueBinding_Blue.cpp:14-16, in Carbon's order.
  interfaces: [ ITr2ValueBinding, INotify ],
  // Tr2PyValueBinding_Blue.cpp:18-50, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isValid", be.READ ],
    [ be.ATTR, "sourceObject", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "sourceAttribute", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "destinationObject", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "destinationAttribute", be.READWRITE | be.NOTIFY | be.PERSIST ]
  ]
})
export class CjsJsValueBinding extends INotify
{

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_isValid (bool) [READ] */
  @type.boolean
  isValid = false;

  /**
   * m_sourceObject (PyObject*) [READWRITE, NOTIFY]: the object the value is read from.
   *
   * @type {?object}
   */
  @type.object.ref()
  sourceObject = null;

  /** m_sourceAttribute (std::string) [READWRITE, NOTIFY, PERSIST] */
  @type.string
  sourceAttribute = "";

  /**
   * m_destinationObject (PyObject*) [READWRITE, NOTIFY]: the object the value is written to.
   *
   * @type {?object}
   */
  @type.object.ref()
  destinationObject = null;

  /** m_destinationAttribute (std::string) [READWRITE, NOTIFY, PERSIST] */
  @type.string
  destinationAttribute = "";

  /**
   * Carbon: Initialize (Tr2PyValueBinding.cpp:59-70): valid when both objects are set and both attribute names are
   * non-empty. Whether the attributes exist is not checked.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Initialize()
  {
    this.isValid = this.sourceObject !== null && this.destinationObject !== null &&
      this.sourceAttribute.length !== 0 && this.destinationAttribute.length !== 0;
  }

  /**
   * Carbon: OnModified (Tr2PyValueBinding.cpp:53-57): re-validates after any member change.
   *
   * @param {string|null} [_value=null] Changed member name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value = null)
  {
    this.Initialize();
    return true;
  }

  /**
   * Carbon: CopyValue (Tr2PyValueBinding.cpp:31-51): when valid, the source's attribute is set on the destination; a
   * source without the attribute sets nothing, as `PyObject_GetAttrString` gives no value.
   *
   * @adapted JavaScript property access replaces the Python attribute calls.
   * @returns {void}
   * @carbon
   */
  CopyValue()
  {
    if (!this.isValid || !(this.sourceAttribute in this.sourceObject)) return;

    this.destinationObject[this.destinationAttribute] = this.sourceObject[this.sourceAttribute];
  }

  /**
   * Copies the value as it stands: Carbon inherits ITr2ValueBinding's default, which ignores the curve set's time
   * (ITr2ValueBinding.h:14-19, trinity a0d47196).
   *
   * @implemented
   * @param {TriCurveSetTime} time The curve set's time.
   * @returns {void}
   * @carbon
   * @delegates ITr2ValueBinding#CopyValueAt
   */
  CopyValueAt(time)
  {
    return ITr2ValueBinding.prototype.CopyValueAt.call(this, time);
  }

}

// Carbon's own query table has no exposure chain.
