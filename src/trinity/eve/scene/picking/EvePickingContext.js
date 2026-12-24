import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/EvePicking.h
// Source: trinity/trinity/Eve/EvePicking.cpp
// Source: trinity/trinity/Eve/EvePicking_Blue.cpp
import { type } from "#schema";

/**
 * Holds the outstanding picking readbacks and the most recent pick result -
 * screen coordinates, hit object and both extra-data words - for a scene.
 */
@be.define({
  name: "EvePickingContext",
  // The last picked object belongs to the scene it was picked from (EvePicking.h:47).
  notOwned: [ "lastPickedObject" ],
  // EvePicking.h:28-29: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EvePicking_Blue.cpp:10-11, in Carbon's order.
  members: []
})
export class EvePickingContext extends IRoot
{
  /** @carbon */
  @type.array("EvePendingPickingReadback")
  readbacks = [];

  /** @carbon */
  @type.uint32
  lastPickedX = 0;

  /** @carbon */
  @type.uint32
  lastPickedY = 0;

  /** @carbon */
  @type.object.ref("IRoot")
  lastPickedObject = null;

  /** @carbon */
  @type.uint32
  lastPickedExtraData1 = 0;

  /** @carbon */
  @type.uint32
  lastPickedExtraData2 = 0;

  /**
   * Records the outcome of a resolved pick: the sampled screen coordinates, the
   * object hit (null for none) and its area index.
   *
   * @implemented
   * @carbon
   * @param {number} x The sampled screen x, stored as an unsigned integer.
   * @param {number} y The sampled screen y, stored as an unsigned integer.
   * @param {*} object The object hit, or null.
   * @param {number} extraData1 The first extra-data word, the area index.
   * @param {number} extraData2 The second extra-data word.
   */
  UpdateResult(x, y, object, extraData1, extraData2)
  {
    this.lastPickedX = Number(x) >>> 0;
    this.lastPickedY = Number(y) >>> 0;
    this.lastPickedObject = object ?? null;
    this.lastPickedExtraData1 = extraData1 >>> 0;
    this.lastPickedExtraData2 = extraData2 >>> 0;
  }

  /**
   * Returns the object from the last resolved pick, or null if nothing was hit;
   * the reference is borrowed and replaced by the next pick.
   *
   * @implemented
   * @carbon
   * @returns {*} The last picked object, or null.
   */
  GetObject()
  {
    return this.lastPickedObject;
  }

  /**
   * Returns the area index from the last resolved pick.
   *
   * @implemented
   * @carbon
   * @returns {number} The first extra-data word.
   */
  GetExtraData1()
  {
    return this.lastPickedExtraData1;
  }

  /**
   * Returns the second extra-data word from the last resolved pick.
   *
   * @implemented
   * @carbon
   * @returns {number} The second extra-data word.
   */
  GetExtraData2()
  {
    return this.lastPickedExtraData2;
  }

  /**
   * Explicit cancellation replaces destruction of Carbon's owning vector.
   *
   *
   * @adapted no destructors: destructs the pending readbacks Carbon's owning vector destroys, and clears the last
   *   result.
   * Carbon: ~EvePickingContext, implicit: m_readbacks (trinity/trinity/Eve/EvePicking.h:42).
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   */
  _Destructor()
  {
    for (let i = 0; i < this.readbacks.length; i++)
    {
      const request = this.readbacks[i];
      request.Destruct();
    }
    this.readbacks.length = 0;
    this.UpdateResult(0, 0, null, 0, 0);
  }
}
