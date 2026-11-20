/** @typedef {import("../blueexposure/BlueWeakHelper.js").BlueWeakHelper} BlueWeakHelper */

/**
 * A graph object's runtime state, held in its `__cjs` field and created only when something needs
 * it (CjsGraph.getState). An object with none has never been asked and is alive.
 *
 * Carbon keeps no such record: a C++ object ends with its last reference. It is never a member, so no value operation reads, copies, clones or saves it.
 */
export class CjsGraphState
{

  /**
   * Where the object is in its life, a CjsGraphState.State. Anything above ALIVE is not alive.
   * @type {number}
   */
  state = CjsGraphState.State.ALIVE;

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
   * The values of `state`.
   * @enum {number}
   */
  static State = Object.freeze({
    ALIVE: 0,
    DESTRUCTING: 1,
    DESTRUCTED: 2
  });

  /** Stable class identity. */
  static className = "CjsGraphState";

}
