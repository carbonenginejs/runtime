
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { IsMatch } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { type } from "#schema";


/**
 * Base for the virtual camera behaviours that contribute a scalar delta to a
 * camera's field of view or roll each update.
 *
 * @abstract
 */
@be.define({
  name: "EveVirtualCameraBehaviourFloatBase",
  abstract: true,
  // EveVirtualCameraBehaviour.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ INotify ],
  // EveVirtualCameraBehaviour_Blue.cpp:13-16, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "active", be.READWRITE | be.PERSIST ]
  ]
})
export class EveVirtualCameraBehaviourFloatBase extends INotify
{
  /** m_active (bool) [READWRITE, PERSIST] */
  @type.boolean
  active = true;


  /** m_name (std::string) [READWRITE, NOTIFY, PERSIST] */
  @type.string
  name = "";

  /**
   * Returns the authored behaviour name shown in tooling.
   *
   * @implemented
   * @carbon
   * @returns {string} The behaviour name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the behaviour name, coercing to a string; subclasses override this to
   * rename the curves they own alongside it.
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
   * Re-applies the current name after a field change, which propagates it to any
   * owned curves through the subclass SetName override.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; only "name" is handled.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "name")) this.SetName(this.name);
    return true;
  }

  /**
   * Reports whether the camera should evaluate this behaviour this update.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the behaviour is active.
   */
  IsActive()
  {
    return this.active;
  }
}

// Exact native Blue exposure: only these identities participate in loading.
