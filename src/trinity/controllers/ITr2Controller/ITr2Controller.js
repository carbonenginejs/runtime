// Source: trinity/trinity/Controllers/ITr2Controller.h
//
// The contract a controller answers to, and the reason 235 call sites in this
// runtime were written as `controller?.Update?.()`.
//
// WHAT WAS WRONG. Our schema already names this interface - EveStretch3 and its
// neighbours declare `@type.list("ITr2Controller") controllers = []` - but no
// class implemented it, so nothing guaranteed that a thing in one of those
// lists could be told to Update, Start or Stop. Every caller hedged instead,
// and a hedge cannot tell "this controller does not care about Update" from
// "this object is not a controller at all". Carbon never has that ambiguity,
// because the base answers the first case and the type system answers the
// second.
//
// THE KEY DETAIL, AND WHY THE HEDGES CAN SIMPLY GO. Only `IsLinked` is pure
// virtual. `Link`, `Unlink`, `Start`, `Stop`, `Update`, `SetVariable` and
// `HandleEvent` all have EMPTY BODIES in Carbon's header. The optional chain
// was emulating exactly that - a call that harmlessly does nothing when the
// controller has no opinion - one call site at a time. Inheriting the empty
// body gives the same behaviour in one place, and turns a genuinely absent
// method back into the error it should be.
//
// TWO INTERFACES, ONE HEADER, as Carbon has them. A plain controller answers
// the eight verbs below; `ITr2ActionController` adds what a controller driving
// controller ACTIONS must also provide, all of it pure virtual there and
// abstract here.
//
// `IRoot`, Carbon's base for both, is not ported: it is Blue's reference-counted
// object root, which a garbage-collected runtime has no use for.

import { meta } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { UnlinkReason } from "../enums.js";
import { exposure as be } from "#be";

export const ITR2_CONTROLLER = Symbol.for("carbonenginejs.interface.ITr2Controller");

/** Contract for an object that controls another between Start and Stop. */
export class ITr2Controller extends IRoot
{

  /**
   * Attaches this controller to its owner.
   *
   * The owner guarantees Link runs before any other method on the controller,
   * which is why the rest may assume an owner without checking for one.
   *
   * @implemented
   * @param {object} _owner The object being controlled.
   * @carbon
   */
  Link(_owner)
  {
  }

  /**
   * Detaches this controller, dropping every reference to the owner.
   *
   * @implemented
   * @param {number} [_reason] An `UnlinkReason`; DELETING means the owner is going away.
   * @carbon
   */
  Unlink(_reason = UnlinkReason.UNLINKING)
  {
  }

  /**
   * Whether this controller is attached to an owner.
   *
   * THE ONE METHOD CARBON MAKES PURE VIRTUAL. There is no sensible default:
   * answering false would let an owner silently skip a linked controller, and
   * answering true would let it drive an unlinked one.
   *
   * @abstract
   * @returns {boolean} Whether Link has run without a matching Unlink.
   * @carbon
   */
  @meta.abstract
  IsLinked()
  {
  }

  /**
   * Begins controlling the owner.
   *
   * @implemented
   * @carbon
   */
  Start()
  {
  }

  /**
   * Stops controlling the owner.
   *
   * @implemented
   * @carbon
   */
  Stop()
  {
  }

  /**
   * Runs one frame's control, between Start and Stop.
   *
   * @implemented
   * @param {number} _normalizedUpdateFrequency Carbon's normalised frame delta.
   * @carbon
   */
  Update(_normalizedUpdateFrequency)
  {
  }

  /**
   * Sets one named controller variable.
   *
   * @implemented
   * @param {string} _name The variable's name.
   * @param {number} _value Its new value.
   * @carbon
   */
  SetVariable(_name, _value)
  {
  }

  /**
   * Handles one instantaneous named event.
   *
   * @implemented
   * @param {string} _eventName The event's name.
   * @carbon
   */
  HandleEvent(_eventName)
  {
  }
}


be.interface({
  name: "ITr2Controller",
  inherit: [ IRoot ]
})(ITr2Controller);


/**
 * Subclasses `Base`, filling in only the contract methods it does not already
 * have.
 *
 * A CLASS THAT IMPLEMENTS A METHOD KEEPS ITS OWN. That is the whole point of
 * the empty bodies: the contract supplies a default where the implementor has
 * no opinion, and stays out of the way where it does.
 *
 * @param {Function} Base The class to extend.
 * @param {Function} Contract The contract whose methods fill the gaps.
 * @param {string[]} names The contract's method names.
 * @returns {Function} The subclass.
 */
export function Adopt(Base, Contract, names)
{
  const Adopted = class extends Base
  {
  };

  for (let i = 0; i < names.length; i++)
  {
    const name = names[i];
    if (name in Adopted.prototype) continue;

    Object.defineProperty(Adopted.prototype, name, {
      value: Contract.prototype[name],
      writable: true,
      configurable: true
    });
  }

  return Adopted;
}
