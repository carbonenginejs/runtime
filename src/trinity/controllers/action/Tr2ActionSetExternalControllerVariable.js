// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetExternalControllerVariable.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetExternalControllerVariable.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetExternalControllerVariable_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch, INotify, BlueClasses } from "#blue";
import { type } from "#schema";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { ITr2ControllerOwner } from "../ITr2ControllerOwner.js";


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
   * @implemented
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
   * Links the destination again if it is not valid, then, on a destination that casts to ITr2ControllerOwner, starts
   * its controllers if asked and sets its variable to the linked controller's source variable, or to `value` without
   * one (cpp:34-62).
   *
   * @implemented
   * @param {object} _controller The driving action controller; Carbon reads the linked one.
   * @carbon
   */
  Start(_controller)
  {
    if (!this.IsDestinationValid())
    {
      this._LinkToDestinationOwner();
    }

    if (this.IsDestinationValid())
    {
      const dest = this.destination.QueryInterface(ITr2ControllerOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (dest === null)
      {
        return;
      }
      if (this.startControllers)
      {
        dest.StartControllers();
      }
      let value = this.value;
      if (this.sourceVariable)
      {
        const variable = this._controller.GetFloatVariableByName(this.sourceVariable);
        if (variable !== undefined)
        {
          value = variable;
        }
      }

      dest.SetControllerVariable(this.variable, value);
    }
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
   * Resolves `destination` (cpp:80-117): when the controller's owner casts to ITr2ControllerOwner, takes the first of
   * its binding roots whose name matches destinationOwner case-insensitively and that casts to ITr2ControllerOwner.
   *
   * @adapted the unordered_map is a plain object; an object is its own root object, whose cast has passed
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
    const controllerOwner = this._controller.GetOwner();
    const owner = controllerOwner === null ? null : controllerOwner.QueryInterface(ITr2ControllerOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (owner === null)
    {
      return;
    }
    owner.GetBindingRoots(bindingPathRoots);
    const destOwner = this.destinationOwner.toLowerCase();

    for (const key in bindingPathRoots)
    {
      if (key.toLowerCase() === destOwner)
      {
        const root = bindingPathRoots[key];
        const target = root === null ? null : root.QueryInterface(ITr2ControllerOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (target !== null)
        {
          this.destination = target;
          return;
        }
      }
    }
  }
}

// Native exposure ends at this concrete table (Tr2ActionSetExternalControllerVariable_Blue.cpp:13-15,27).
