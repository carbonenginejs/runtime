// Source: blueexposure/include/BlueSmartPtr.h:384-476 (BlueWeakRefBase)
// Source: blueexposure/include/BlueSmartPtr.h:482-514 (BlueWeakRef<T>)
// Source: blueexposure/include/BlueTypes.h:518-547 (IWeakRef, IWeakObject)
//
// A pointer that does not keep its object, and is set to null when the object goes. The holder registers itself with
// its object's weak list (BlueWeakHelper) when it is assigned, and leaves it when it is reassigned or ended; the object
// tells every registered holder when it goes (`WeakRefNotify`).
//
// Carbon's template `BlueWeakRef<T>` adds only typed casts to `BlueWeakRefBase`, so one class carries both. The member
// is never replaced, only assigned through, so no plain write can skip the registration.
//
// The registered thing is this small holder, which has no pointer back to the object that owns it. A holder dropped
// without `_Destructor` leaves one entry in its object's list until that object is notified, and keeps nothing else.
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { BlueWeakHelper } from "../../global/blueexposure/BlueWeakHelper.js";

/**
 * Carbon's `BlueWeakRefBase` and `BlueWeakRef<T>`: a weak pointer to a Blue object.
 *
 * Every Blue class takes weak references unless it opts out (`TYPEDEF_BLUECLASS`,
 * blueexposure/include/BlueClass.h:249-253); the object's list lives in its graph state.
 *
 * Carbon: BlueWeakRefBase (blueexposure/include/BlueSmartPtr.h:384-476)
 * Carbon: BlueWeakRef (blueexposure/include/BlueSmartPtr.h:482-514)
 * @carbon
 */
export class BlueWeakRef
{

  /**
   * The object, or null; Carbon's protected `m_pointer`.
   * @type {?object}
   */
  _pointer = null;

  /**
   * `BlueWeakRefBase(const Class& other)` (BlueSmartPtr.h:398-401): a new reference to what `other` refers to,
   * registered on its own.
   *
   * @param {BlueWeakRef} other The reference to copy.
   * @returns {BlueWeakRef} The new reference.
   */
  static create__Other(other)
  {
    const ref = new BlueWeakRef();
    ref.Assign(other._pointer);
    return ref;
  }

  /**
   * `BlueWeakRefBase(IRoot* r)` (BlueSmartPtr.h:403-406), and `BlueWeakRef(T* r)` (:499-501): a new reference to
   * an object.
   *
   * @param {?object} r The object, or null.
   * @returns {BlueWeakRef} The new reference.
   */
  static create__IRoot(r)
  {
    const ref = new BlueWeakRef();
    ref.Assign(r);
    return ref;
  }

  /**
   * `~BlueWeakRefBase` (BlueSmartPtr.h:392-395): leaves the object's list.
   *
   * Carbon: ~BlueWeakRefBase (blueexposure/include/BlueSmartPtr.h:392-395).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.Assign(null);
  }

  /**
   * Carbon's `operator=(const Class& other)` (BlueSmartPtr.h:408-413), which JavaScript cannot overload: refers to
   * what `other` refers to.
   *
   * @renamed operator=
   * @param {BlueWeakRef} other The reference to copy.
   * @returns {BlueWeakRef} This reference.
   */
  Copy(other)
  {
    this.Assign(other._pointer);
    return this;
  }

  /**
   * Carbon's `operator<` (BlueSmartPtr.h:421-424), which orders by address.
   *
   * @renamed operator<
   * @notSupported JavaScript has no object addresses to order by.
   * @param {BlueWeakRef} other The other reference.
   * @returns {never}
   */
  LessThan(other)
  {
    throw new TypeError("BlueWeakRef.LessThan: JavaScript has no object addresses to order by.");
  }

  /**
   * Carbon's `operator!` (BlueSmartPtr.h:426-430), which JavaScript cannot overload: whether it refers to nothing.
   *
   * @renamed operator!
   * @returns {boolean} True when the pointer is null.
   */
  IsNull()
  {
    return this._pointer === null;
  }

  /**
   * Carbon's `operator IRoot*` (BlueSmartPtr.h:432-436) and `operator T*` (:503-506), which JavaScript cannot
   * overload: the object, or null. `operator->` (:438-444, :508-514) also returns it; Carbon locks it for the call,
   * and JavaScript holds it for as long as the caller does.
   *
   * @renamed operator IRoot*
   * @returns {?object} The object, or null.
   */
  Get()
  {
    return this._pointer;
  }

  /**
   * `IWeakRef::WeakRefNotify` (BlueSmartPtr.h:446-450): the object is going, so the pointer is set to null. The
   * object's list has already dropped this reference.
   *
   * @implemented
   * @param {object} _obj The object that is going.
   * @returns {void}
   */
  WeakRefNotify(_obj)
  {
    this._pointer = null;
  }

  /**
   * `Assign` (BlueSmartPtr.h:453-473): leaves the old object's list, then joins the new one's and refers to it.
   *
   * @adapted Carbon's is private behind `operator=(IRoot*)` (:415-419), which only calls it; JavaScript cannot
   *   overload `=`, so this is the door. An object that is being destructed, or has been, is not referred to: in
   *   C++ it no longer exists, and here its list is never notified again. Carbon registers only with an object
   *   that answers `IWeakObject` (BlueSmartPtr.h:463-469) and otherwise refers to nothing; here every object
   *   answers, since its list is created on first use in its graph state.
   * @param {?object} p The object, or null.
   * @returns {void}
   */
  Assign(p)
  {
    const old = this._pointer;
    if (old !== null) old.__cjs.weak.WeakRefUnregister(this);

    this._pointer = null;

    if (p !== null && !CjsGraph.isDestructed(p))
    {
      const state = CjsGraph.getState(p);
      (state.weak ??= new BlueWeakHelper()).WeakRefRegister(this);
      this._pointer = p;
    }
  }

  /** Stable class identity. */
  static className = "BlueWeakRef";

}
