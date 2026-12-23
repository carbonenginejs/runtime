// Source: trinity/trinity/Controllers/Actions/ITr2ControllerAction.h
//
// The contract a controller ACTION answers to - the other half of the pair
// whose controller side is ITr2Controller.js. Carbon gives every lifecycle
// verb here an EMPTY BODY: an action that does not care about Link, Unlink,
// Start, Stop or RebaseSimTime inherits a harmless nothing, and only
// CanTransition has an opinionated default (true). Before this contract was
// ported, 10 of our 18 concrete actions lacked Stop, 10 lacked Unlink and 8
// lacked Link, so every owner of an `actions` list hedged each call with
// `action.Stop?.()` - emulating the empty body one call site at a time.
//
// The statics below predate the contract: they are shared JavaScript adapters
// the concrete actions use to duck-type their OWNERS (which have no common
// contract yet). They are unrelated to the instance surface.

import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";



/** Contract for an action a controller drives between Start and Stop. */
export class ITr2ControllerAction extends IRoot
{

  /**
   * Attaches this action to the controller that will drive it.
   *
   * @implemented
   * @param {object} _controller The driving action controller.
   * @carbon
   */
  Link(_controller)
  {
  }

  /**
   * Detaches this action, dropping every reference to the controller.
   *
   * @implemented
   * @carbon
   */
  Unlink()
  {
  }

  /**
   * Begins the action.
   *
   * @implemented
   * @param {object} _controller The driving action controller.
   * @carbon
   */
  Start(_controller)
  {
  }

  /**
   * Stops the action.
   *
   * @implemented
   * @param {object} _controller The driving action controller.
   * @carbon
   */
  Stop(_controller)
  {
  }

  /**
   * Shifts any absolute sim-clock times this action holds.
   *
   * @implemented
   * @param {number} _diff Seconds added to the sim clock.
   * @carbon
   */
  RebaseSimTime(_diff)
  {
  }

  /**
   * Whether the owning state may transition away while this action runs.
   *
   * THE ONE METHOD CARBON GIVES A CONCRETE DEFAULT: an action does not hold
   * its state hostage unless it says so.
   *
   * @implemented
   * @returns {boolean} True unless the action needs to finish first.
   * @carbon
   */
  CanTransition()
  {
    return true;
  }

  /**
   * Resolves the object an action operates on, preferring an explicitly supplied
   * owner over the controller's own owner.
   *
   * @param {object} controller The driving controller; its GetOwner is used when no owner is given.
   * @param {object|null} [owner] An explicitly supplied owner.
   * @returns {object} The owner.
   */
  static getOwner(controller, owner = null)
  {
    return owner ?? controller.GetOwner();
  }

  /**
   * Throws a TypeError naming the calling method when an action is invoked
   * without a controller.
   *
   * @param {object|null} controller The controller to check.
   * @param {string} methodName The name of the calling method, used in the error.
   * @returns {object} The controller.
   */
  static requireController(controller, methodName)
  {
    if (!controller)
    {
      throw new TypeError(`${methodName} expects a Tr2Controller as a parameter.`);
    }
    return controller;
  }

  /**
   * Calls a method on a duck-typed target if it exists, returning undefined
   * rather than throwing when the target does not implement it.
   *
   * @param {*} target The target to call.
   * @param {string} methodName The method's name.
   * @param {...*} args The arguments passed to the method.
   * @returns {*} The method's result, or undefined when the target lacks it.
   */
  static callTarget(target, methodName, ...args)
  {
    return this.hasFunction(target, methodName) ? target[methodName](...args) : undefined;
  }

  /**
   * Converts a value to a finite number, substituting the fallback for NaN and
   * infinities.
   *
   * @param {*} value The value to convert.
   * @param {number} [fallback] The value used when the conversion is not finite.
   * @returns {number} The finite number, or the fallback.
   */
  static toNumber(value, fallback = 0)
  {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  /**
   * Checks whether a value is an object carrying the named key, including
   * inherited keys.
   *
   * @param {*} value The value to check.
   * @param {string} key The key's name.
   * @returns {boolean} Whether the value is an object with the key.
   */
  static hasProperty(value, key)
  {
    return !!value && typeof value === "object" && key in value;
  }

  /**
   * Checks whether a value is an object whose named key is callable.
   *
   * @param {*} value The value to check.
   * @param {string} key The key's name.
   * @returns {boolean} Whether the key holds a function.
   */
  static hasFunction(value, key)
  {
    return this.hasProperty(value, key) && typeof value[key] === "function";
  }

  /**
   * Narrows a value to an object reference, returning null for primitives and
   * nullish values.
   *
   * @param {*} value The value to narrow.
   * @returns {object|null} The value when it is an object, otherwise null.
   */
  static asObject(value)
  {
    return value && typeof value === "object" ? value : null;
  }

  /**
   * Reads a property from a duck-typed target, returning undefined when the
   * target is not an object or lacks the key.
   *
   * @param {*} target The target to read.
   * @param {string} propertyName The property's name.
   * @returns {*} The property's value, or undefined.
   */
  static getProperty(target, propertyName)
  {
    return this.hasProperty(target, propertyName) ? target[propertyName] : undefined;
  }

  /**
   * Resolves the object held by an owner's named parameter, accepting
   * GetParameterObject, parameterObject or object as the payload accessor.
   *
   * @param {*} owner The owner whose parameter is looked up by GetParameterByName.
   * @param {string} name The parameter's name.
   * @returns {object|null} The parameter's object, or null.
   */
  static getParameterOwner(owner, name)
  {
    const parameter = this.callTarget(owner, "GetParameterByName", name);
    if (!parameter)
    {
      return null;
    }
    return this.asObject(this.callTarget(parameter, "GetParameterObject") ?? this.getProperty(parameter, "parameterObject") ?? this.getProperty(parameter, "object"));
  }

  /**
   * Finds a named sound emitter on the owner, or null when the owner exposes no
   * emitter lookup.
   *
   * @param {*} owner The owner to search.
   * @param {string} name The emitter's name.
   * @returns {object|null} The emitter, or null.
   */
  static findSoundEmitter(owner, name)
  {
    return this.callTarget(owner, "FindSoundEmitter", name) ?? null;
  }

  /**
   * Resolves an owner's animation controller from either the
   * GetAnimationController method or the animationController property.
   *
   * @param {*} owner The owner to read.
   * @returns {object|null} The animation controller, or null.
   */
  static getAnimationController(owner)
  {
    return this.callTarget(owner, "GetAnimationController") ?? this.getProperty(owner, "animationController") ?? null;
  }
}


be.interface({
  name: "ITr2ControllerAction",
  inherit: [ IRoot ]
})(ITr2ControllerAction);
