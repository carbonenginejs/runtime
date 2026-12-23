// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetExternalControllerVariable.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetExternalControllerVariable.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetExternalControllerVariable_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch, INotify } from "#blue";
import { type } from "#schema";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";


/**
 * Controller action that writes a constant or source-variable value into a
 * controller variable on a different object, named by destinationOwner among the
 * owner's binding roots.
 */
@be.define({
  name: "Tr2ActionSetExternalControllerVariable",
  // Tr2ActionSetExternalControllerVariable.h:14-16: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction, INotify ],
  // Tr2ActionSetExternalControllerVariable_Blue.cpp:12-24, in Carbon's order.
  interfaces: [ ITr2ControllerAction, INotify ],
  members: [
    [ be.ATTR, "destinationOwner", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "destination", be.READ ],
    [ be.ATTR, "variable", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceVariable", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "startControllers", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "destinationIsValid" ]
  ]
})
export class Tr2ActionSetExternalControllerVariable extends ITr2ControllerAction
{
  /**
   * Binding-root name used to resolve the object whose controller variable is changed.
   * @type {string}
   */


  @type.sharedString
  destinationOwner = "";

  /**
   * Resolved destination owner; native BlueWeakRef<IRoot>, retained as a live JavaScript reference.
   * @type {IRoot|null}
   */
  @type.object.weak("IRoot")
  destination = null;

  /**
   * Name of the destination controller variable written on Start.
   * @type {string}
   */
  @type.sharedString
  variable = "";

  /**
   * Constant float value, also used when the selected source variable is unavailable.
   * @type {number}
   */
  @type.float32
  value = 0;

  /**
   * Optional linked-controller float-variable name sampled instead of the authored constant.
   * @type {string}
   */
  @type.sharedString
  sourceVariable = "";

  /**
   * Whether Start first starts the resolved destination controllers before writing the variable.
   * @type {boolean}
   */
  @type.boolean
  startControllers = false;

  /**
   * Reports whether a destination owner has resolved, without validating the variable or relinking.
   *
   * @implemented
   * @returns {boolean} Whether the cached destination is non-null.
   */
  @type.boolean
  get destinationIsValid()
  {
    return this.IsDestinationValid();
  }

  /** @carbon */
  _controller = null;


  /**
   * Links to the destination owner.
   *
   * @adapted retains the existing binding-roots adapter. Native checks
   *   ITr2ControllerOwner on the owner, GetRootObject result and selected target;
   *   those nominal owner declarations are incomplete in the current domain.
   * @param {object} controller The driving action controller.
   * @carbon
   */
  Link(controller)
  {
    this._controller = controller;
    this._LinkToDestinationOwner();
  }

  /**
   * Clears the destination owner.
   *
   * @implemented
   * @carbon
   */
  Unlink()
  {
    this.destination = null;
    this._controller = null;
  }

  /**
   * Starts the destination if requested, then samples and writes its variable.
   *
   * @adapted Uses the existing JavaScript owner-binding adapter rather than native
   *   interface casts. A supplied controller refreshes the stored link. Missing
   *   source values use the authored constant; nonfinite source values are copied.
   *   Native Start keeps Link's controller rather than replacing it. That existing
   *   no-argument/refresh convenience remains outside this model-base removal.
   * @param {object} [controller] The driving action controller; the linked one by default, and nothing happens without
   *   one.
   * @carbon
   */
  Start(controller = this._controller)
  {
    if (!controller)
    {
      return;
    }
    this._controller = controller;
    if (!this.IsDestinationValid())
    {
      this._LinkToDestinationOwner();
    }
    if (!this.IsDestinationValid())
    {
      return;
    }
    if (this.startControllers)
    {
      ITr2ControllerAction.callTarget(this.destination, "StartControllers");
    }
    const value = this.sourceVariable ? this._controller.GetFloatVariableByName(this.sourceVariable) ?? this.value : this.value;
    Tr2ActionSetExternalControllerVariable._setControllerVariable(this.destination, this.variable, value);
  }

  /**
   * Relinks the destination on the native destinationOwner notification.
   *
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "destinationOwner")) this._LinkToDestinationOwner();
    return true;
  }

  /**
   * Checks whether the destination owner resolved: Carbon's m_destination is a BlueWeakRef (h:36), null once its
   * object ends, and Start links the owner again (cpp:36-39).
   *
   * @adapted our weak rows do not clear when their object ends, so an ended destination reads as none; goes when they do
   * @returns {boolean} Whether a destination is held and not destructed.
   * @carbon
   */
  IsDestinationValid()
  {
    return this.destination !== null && !this.destination.IsDestructed();
  }

  /**
   * Checks whether a target variable name is authored.
   * Custom: native declares this method but provides no body or Blue exposure.
   *
   * @adapted
   * @returns {boolean} Whether a variable name is authored.
   * @carbon
   */
  IsVariableValid()
  {
    return !!this.variable;
  }

  /**
   * Resolves `destination` (cpp:80-117): takes the first of the controller owner's binding roots whose name matches
   * destinationOwner case-insensitively. Carbon also returns unless the owner and its root object cast to
   * ITr2ControllerOwner, and skips a matching root that does not; here an owner without GetBindingRoots gives no
   * roots, and a matching root is taken whatever it is.
   *
   * @adapted
   * @carbon
   */
  _LinkToDestinationOwner()
  {
    this.destination = null;

    if (this._controller === null)
    {
      return;
    }
    const bindingPathRoots = {};
    const owner = this._controller.GetOwner();
    ITr2ControllerAction.callTarget(owner, "GetBindingRoots", bindingPathRoots);
    const destOwner = this.destinationOwner.toLowerCase();

    for (const [name, root] of Object.entries(bindingPathRoots))
    {
      if (name.toLowerCase() === destOwner)
      {
        this.destination = root;
        return;
      }
    }
  }

  /**
   * Writes the value through the destination's SetControllerVariable, returning
   * false when the destination or the method is absent. Empty names are forwarded.
   *
   * @param {object|null} destination The object whose controller variable is set.
   * @param {string} variable The variable's name.
   * @param {number} value The value.
   * @returns {boolean} Whether the destination has SetControllerVariable and it was called.
   */
  static _setControllerVariable(destination, variable, value)
  {
    if (!destination)
    {
      return false;
    }
    if (ITr2ControllerAction.hasFunction(destination, "SetControllerVariable"))
    {
      destination.SetControllerVariable(variable, value);
      return true;
    }
    return false;
  }
}

// Native exposure ends at this concrete table (Tr2ActionSetExternalControllerVariable_Blue.cpp:13-15,27).
