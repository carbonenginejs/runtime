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

  /**
   * Registers a weak owner and its unbound member function (Tr2Event.h:60-74). Carbon's broadcast assert (:64, :72) is
   * compiled out of the release build, with the m_inBroadcast flag it reads (:52-54).
   *
   * @param {object} owner The listener object, held weakly.
   * @param {Function} method The member function called on `owner` at each broadcast.
   * @adapted JavaScript has no templates: the member function is an argument, one method serves Carbon's const and
   *   non-const forms, and the member function itself is registered where Carbon registers a MethodWrapper instantiation
   * @carbon
   */
  RegisterListener(owner, method)
  {
    this.Register(owner, method);
  }

  /**
   * Unregisters one member, or all members of an owner (Tr2Event.h:76-102). Carbon's asserts (:80, :88, :96, :99-100)
   * are compiled out of the release build.
   *
   * @param {object} owner The listener object to remove.
   * @param {Function} [method] The member to remove; when omitted, every entry of `owner` is removed.
   * @returns {void} Nothing; the single-member path returns what `Unregister` returns, which is nothing.
   * @adapted JavaScript has no templates or overloads: an optional member argument selects Carbon's three forms
   * @carbon
   */
  UnregisterListener(owner, method)
  {
    if (method !== undefined) return this.Unregister(owner, method);
    this.listeners = this.listeners.filter(entry => entry.owner.deref() !== owner);
  }

  /**
   * WeakRef substitutes for BlueWeakRefBase; JS keeps the dereferenced owner live during callbacks.
   *
   * Drops entries whose owner has been collected, then calls each remaining listener with the arguments
   * (Tr2Event.h:104-118). Carbon's m_inBroadcast flag (:107-110) exists only with asserts enabled.
   *
   * @param {...*} args The arguments passed to every listener.
   * @adapted WeakRef stands in for BlueWeakRefBase; there is no Lock or Unlock, the dereferenced owner stays alive;
   *   each stored member function is called through methodWrapper where Carbon calls the stored wrapper
   * @carbon
   */
  Broadcast(...args)
  {
    this.listeners = this.listeners.filter(entry => entry.owner.deref() !== undefined);
    for (let i = 0; i < this.listeners.length; i++)
    {
      const entry = this.listeners[i];
      Tr2Event.methodWrapper(entry.owner.deref(), entry.callback, ...args);
    }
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
   * Removes the matching native owner/callback pair (Tr2Event.h:134-141).
   *
   * Carbon known defect CE-469 (Tr2Event.h:134-141): with no matching pair Carbon erases end(), which is undefined
   * behaviour with nothing defined to reproduce; the port removes nothing.
   *
   * @param {object} owner The listener object of the pair.
   * @param {Function} callback The callback of the pair.
   * @adapted Carbon known defect CE-469: an unmatched pair removes nothing
   * @carbon
   */
  Unregister(owner, callback)
  {
    const index = this.listeners.findIndex(entry => entry.owner.deref() === owner && entry.callback === callback);
    if (index !== -1) this.listeners.splice(index, 1);
  }
}
