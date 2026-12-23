// Source: trinity/trinity/Tr2Event.h
import { meta } from "#schema";

/**
 * Native weak-owner multicast event. JavaScript passes template method arguments explicitly.
 *
 * @carbon
 */
@meta.define("Tr2Event")
export class Tr2Event
{
  /** @carbon */
  listeners = [];
  /** @carbon */
  inBroadcast = false;

  /**
   * Registers a weak owner and its unbound member function (Tr2Event.h:58-64).
   *
   * @param {object} owner The listener object, held weakly.
   * @param {Function} method The member function called on `owner` at each broadcast.
   * @throws {Error} When called during a broadcast.
   * @adapted JavaScript has no templates: the member function is an argument, one method serves Carbon's const and
   *   non-const forms, the member function itself is registered where Carbon registers a MethodWrapper instantiation,
   *   and the assert throws
   * @carbon
   */
  RegisterListener(owner, method)
  {
    if (this.inBroadcast) throw new Error("Trying to register a listener while broadcasting an event");
    this.Register(owner, method);
  }

  /**
   * Unregisters one member, or all members of an owner (Tr2Event.h:78-105).
   *
   * @param {object} owner The listener object to remove.
   * @param {Function} [method] The member to remove; when omitted, every entry of `owner` is removed.
   * @returns {void} Nothing; the single-member path returns what `Unregister` returns, which is nothing.
   * @throws {Error} When called during a broadcast, or when no matching listener is registered.
   * @adapted JavaScript has no templates or overloads: an optional member argument selects Carbon's three forms; the
   *   asserts throw, and the owner-only form throws when nothing was removed without Carbon's exemption for an owner
   *   whose reference count is 0
   * @carbon
   */
  UnregisterListener(owner, method)
  {
    if (this.inBroadcast) throw new Error("Trying to unregister a listener while broadcasting an event");
    if (method !== undefined) return this.Unregister(owner, method);
    const count = this.listeners.length;
    this.listeners = this.listeners.filter(entry => entry.owner.deref() !== owner);
    if (this.listeners.length === count) throw new Error("Trying to unregister an unregistered listener");
  }

  /**
   * WeakRef substitutes for BlueWeakRefBase; JS keeps the dereferenced owner live during callbacks.
   *
   * Drops entries whose owner has been collected, then calls each remaining listener with the arguments.
   *
   * @param {...*} args The arguments passed to every listener.
   * @adapted WeakRef stands in for BlueWeakRefBase; there is no Lock or Unlock, the dereferenced owner stays alive;
   *   inBroadcast is set in every build where Carbon sets it only with asserts enabled, and each stored member function
   *   is called through methodWrapper where Carbon calls the stored wrapper
   * @carbon
   */
  Broadcast(...args)
  {
    this.inBroadcast = true;
    try
    {
      this.listeners = this.listeners.filter(entry => entry.owner.deref() !== undefined);
      for (const entry of this.listeners) Tr2Event.methodWrapper(entry.owner.deref(), entry.callback, ...args);
    }
    finally { this.inBroadcast = false; }
  }

  /**
   * Explicit method argument replaces Carbon's template parameter (Tr2Event.h:148-151).
   *
   * @param {object} owner The object the method is called on.
   * @param {Function} method The member function to call.
   * @param {...*} args The arguments passed to the method.
   * @returns {*} What the method returns.
   * @adapted JavaScript has no templates: the member function is an argument, and its result is returned where Carbon's
   *   wrapper returns nothing
   * @carbon
   */
  static methodWrapper(owner, method, ...args)
  {
    return method.apply(owner, args);
  }

  /**
   * JS has no const-qualified methods; Carbon's const wrapper calls the same member (h:157-160).
   *
   * @param {object} owner The object the method is called on.
   * @param {Function} method The member function to call.
   * @param {...*} args The arguments passed to the method.
   * @returns {*} What the method returns.
   * @adapted JavaScript has no const methods or templates: the same call as methodWrapper, the member function an
   *   argument and its result returned where Carbon's wrapper returns nothing
   * @carbon
   */
  static constMethodWrapper(owner, method, ...args)
  {
    return method.apply(owner, args);
  }

  /**
   * Appends the native owner/callback pair (Tr2Event.h:126-132). A pair registered twice is called twice.
   *
   * @param {object} owner The listener object, held weakly.
   * @param {Function} callback The function called on `owner` at each broadcast.
   * @adapted WeakRef replaces BlueWeakRefBase; the duplicate check is a CCP_ASSERT_M (:129), compiled out of the release build.
   * @carbon
   */
  Register(owner, callback)
  {
    this.listeners.push({ owner: new WeakRef(owner), callback });
  }

  /**
   * Removes the matching native owner/callback pair (Tr2Event.h:135-143).
   *
   * @param {object} owner The listener object of the pair.
   * @param {Function} callback The callback of the pair.
   * @throws {Error} When no matching pair is registered.
   * @implemented
   * @carbon
   */
  Unregister(owner, callback)
  {
    const index = this.listeners.findIndex(entry => entry.owner.deref() === owner && entry.callback === callback);
    if (index === -1) throw new Error("Trying to unregister an unregistered listener");
    this.listeners.splice(index, 1);
  }
}
