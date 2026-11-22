import { exposure as be } from "#be";
import { IRoot } from "../../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/UI/EveTacticalOverlay.h
// Source: trinity/trinity/Eve/UI/EveTacticalOverlay.cpp
// Source: trinity/trinity/Eve/UI/EveTacticalOverlay_Blue.cpp
import { vec3 } from "#math/vec3";
import { type } from "#schema";

/**
 * One object tracked by the tactical overlay, sampling a translation curve for
 * its position and velocity and carrying the radius and flags the overlay
 * presents it with.
 */
@be.define({
  name: "EveTacticalOverlayTrackObject",
  // EveTacticalOverlay.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveTacticalOverlay_Blue.cpp:8-15, in Carbon's order.
  members: [
    [ be.ATTR, "translationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isAggressive", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "showVelocity", be.READWRITE | be.PERSIST ]
  ]
})

export class EveTacticalOverlayTrackObject extends IRoot
{
  @type.object.ref("ITriVectorFunction")
  translationCurve = null;

  @type.vec3
  position = vec3.create();

  @type.float32
  radius = 0;

  @type.boolean
  isAggressive = false;

  @type.boolean
  showVelocity = true;

  /** @carbon */
  _velocity = vec3.create();

  /**
   * Samples the translation curve at the update context's time, storing the
   * position and the curve derivative as the tracked velocity; does nothing when
   * no curve is assigned.
   *
   * @adapted Carbon vector functions use output pointers; runtime curves use the established
   *   time-first, out-last calling convention.
   * @carbon
   */

  UpdatePosition(updateContext)
  {
    if (!this.translationCurve) return;
    const time = updateContext.GetTime();
    this.translationCurve.GetValueDotAt__Ticks(time, this._velocity);
    this.translationCurve.GetValueAt__Ticks(time, this.position);
  }

  /**
   * Copies the velocity sampled by the last UpdatePosition into out.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript follows the runtime vector
   *   out-parameter convention.
   * @carbon
   */

  GetVelocity(out)
  {
    return vec3.copy(out, this._velocity);
  }

  /**
   * Copies the tracked position into out.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript follows the runtime vector
   *   out-parameter convention.
   * @carbon
   */

  GetPosition(out)
  {
    return vec3.copy(out, this.position);
  }

  /**
   * Returns the authored radius the overlay sizes this object's marker from.
   *
   * @implemented
   * @carbon
   */

  GetRadius()
  {
    return this.radius;
  }

  /**
   * Reports whether the object is flagged as aggressive, which the overlay uses
   * to choose its presentation.
   *
   * @implemented
   * @carbon
   */

  IsAggressive()
  {
    return this.isAggressive;
  }

  /**
   * Reports whether the overlay should draw this object's velocity indicator.
   *
   * @implemented
   * @carbon
   */

  ShowVelocity()
  {
    return this.showVelocity;
  }
}
