/** @typedef {import("../BlueWeakHelper.js").BlueWeakHelper} BlueWeakHelper */

/**
 * Keeps graph lifecycle, weak-reference and script-wrapper state together for each JavaScript object.
 * A guid or lifetime operation creates the `__cjs` record on demand. Before then, the object is active.
 *
 * Carbon keeps weak and wrapper state in native objects and uses the C++ reference count for lifetime.
 * The JavaScript record is runtime bookkeeping outside the member table, so only internal values carry the session identifiers.
 */
export class CjsGraphState
{

  /**
   * Where the object is in its life, a CjsGraphState.State.
   * @type {number}
   */
  state = CjsGraphState.State.ACTIVE;

  /**
   * Whether the object is prepared; kept apart from `state`, which it never changes.
   * @type {boolean}
   */
  prepared = false;

  /**
   * The object's session identity, 0 until it is first asked for. Never saved.
   * @type {number}
   */
  guid = 0;

  /**
   * The source record's session guid for a built object. Independent of this object's own guid.
   * @type {?number}
   */
  buildID = null;

  /**
   * The weak references registered with the object, null until the first one: Carbon's `BlueWeakAdapter::mWeak`
   * (blueexposure/include/BlueWeakRef.h:86), which every weak-capable object holds. Kept here so no object gains a
   * field.
   * @type {?BlueWeakHelper}
   */
  weak = null;

  /**
   * The object's script wrapper, null until one is made: Carbon's `BlueLockData::mWrapper`
   * (blueexposure/include/IBlueClasses.h:111-115), held beside every Blue object. Blue's wrapper keeps one per object
   * through it.
   * @type {?object}
   */
  wrapper = null;

  /**
   * A root's last walk cost in milliseconds, 0 until it is first walked. `CjsBlueScheduler.GetWalkTime` uses it
   * to decide whether a whole walk fits in the remaining allowance. Never saved.
   * @type {number}
   */
  walkCost = 0;

  /**
   * While PENDING, the object's slot in the desMan's pending list; -1 otherwise. The desMan takes an entry off by
   * leaving null in its slot. Never saved.
   * @type {number}
   */
  pendingIndex = -1;

  /**
   * The values of `state`. INDESTRUCTIBLE lives the whole
   * session; ACTIVE is alive; PENDING waits on the desMan for a claims walk; DESTRUCTED has ended, or is ending.
   * @enum {number}
   */
  static State = Object.freeze({
    INDESTRUCTIBLE: -1,
    ACTIVE: 0,
    PENDING: 1,
    DESTRUCTED: 2
  });

  /** Stable class identity. */
  static className = "CjsGraphState";

}
