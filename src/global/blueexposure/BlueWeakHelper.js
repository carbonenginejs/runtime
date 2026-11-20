// Source: blueexposure/include/BlueWeakRef.h:19-65 (BlueWeakHelper)
// Source: blueexposure/include/BlueWeakRef.h:68-87 (BlueWeakAdapter::mWeak, the member that holds one)
//
// The list of weak references to one object. Carbon gives every weak-capable object a `BlueWeakHelper` member
// (`BlueWeakAdapter::mWeak`); here an object's helper is held in its graph state (`CjsGraphState.weak`), created on the
// first register, so an object nobody refers to weakly holds none and no object gains a field.

/**
 * @typedef {object} IWeakRef
 * Carbon's `IWeakRef` (blueexposure/include/BlueTypes.h:520-530): something told when the object it refers to goes.
 * @property {function(object): void} WeakRefNotify Called with the departing object.
 */

/**
 * Carbon's `BlueWeakHelper`: the weak references registered with one object, and the loop that tells them it is
 * going.
 *
 * A list, not a set: the same reference may register more than once, and then needs as many unregisters and gets as
 * many notifies (blueexposure/include/BlueTypes.h:538-542).
 *
 * Carbon: BlueWeakHelper (blueexposure/include/BlueWeakRef.h:19-65)
 * @carbon
 */
export class BlueWeakHelper
{

  /**
   * The registered references; Carbon's `mRefs`.
   * @type {IWeakRef[]}
   */
  _refs = [];

  /**
   * `HaveWeakRefs` (BlueWeakRef.h:25): whether any reference is registered.
   *
   * @implemented
   * @returns {boolean} True when the list is not empty.
   */
  HaveWeakRefs()
  {
    return this._refs.length !== 0;
  }

  /**
   * `NotifyWeakRefs` (BlueWeakRef.h:26-37): tells every registered reference that `obj` is going and empties the list.
   * Each entry is popped before it is told, so a callback that unregisters, or registers, changes only what is still
   * to come: one already popped is not found, one not yet popped is never told, and a new one is reached.
   *
   * @adapted A callback that throws does not stop the loop: the rest are still told and the first error is rethrown
   *   once the list is empty. A C++ exception would leave them untold; Carbon's own `BlueWeakRefBase::WeakRefNotify`
   *   cannot throw, and an object is notified once, so an untold reference would hold the object for ever.
   * @param {object} obj The object that is going.
   * @returns {void}
   */
  NotifyWeakRefs(obj)
  {
    const refs = this._refs;
    let failed = false, error;

    while (refs.length !== 0)
    {
      const wr = refs.pop();
      try
      {
        wr.WeakRefNotify(obj);
      }
      catch (e)
      {
        if (!failed)
        {
          failed = true;
          error = e;
        }
      }
    }

    if (failed) throw error;
  }

  /**
   * `WeakRefRegister` (BlueWeakRef.h:40-43): adds a reference to the list.
   *
   * @implemented
   * @param {IWeakRef} ref The reference.
   * @returns {void}
   */
  WeakRefRegister(ref)
  {
    this._refs.push(ref);
  }

  /**
   * `WeakRefUnregister` (BlueWeakRef.h:45-58): removes one registration of a reference. A reference already popped
   * by `NotifyWeakRefs` is not found, and nothing happens, as Carbon's guard allows.
   *
   * @implemented
   * @param {IWeakRef} ref The reference.
   * @returns {void}
   */
  WeakRefUnregister(ref)
  {
    const refs = this._refs;
    const it = refs.indexOf(ref);
    if (it !== -1) refs.splice(it, 1);
  }

  /** Stable class identity. */
  static className = "BlueWeakHelper";

}
