// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { INotify } from "#blue";
import { EveVirtualCameraBehaviourFloatBase } from "./EveVirtualCameraBehaviourFloatBase.js";


/**
 * Float behaviour that lags a scalar camera value behind the value the other
 * behaviours produced, smoothing sudden changes.
 */
@be.define({
  name: "EveVirtualCameraBehaviourFloatDamping",
  // EveVirtualCameraBehaviour.h:114-115: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourFloatBase ],
  // EveVirtualCameraBehaviour_Blue.cpp:70-73, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "dampingFactor", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveVirtualCameraBehaviourFloatBase
})
export class EveVirtualCameraBehaviourFloatDamping extends EveVirtualCameraBehaviourFloatBase
{
  /** m_dampingRatio (float) [READWRITE, PERSIST]: the share of the way the value moves toward the current each update. */
  @type.float32
  dampingFactor = 1;

  /** @carbon */
  _lastValue = 0;

  /**
   * Names the behaviour "Damping"; the default damping factor of 1 follows the
   * input exactly.
   */
  constructor()
  {
    super();
    this.name = "Damping";
  }

  /**
   * Moves the retained value a dampingFactor fraction of the way towards the
   * incoming value and returns the difference, so the accumulated result lands
   * on the smoothed value; the first update (local time at or below zero) only
   * seeds the retained value and contributes nothing.
   *
   * @implemented
   * @carbon
   * @param {EveVirtualCamera} _camera The camera; unused.
   * @param {number} current The running value to smooth towards.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {number} localElapsedTime The camera's local elapsed time in seconds; at or below zero it seeds the retained value.
   * @returns {number} The delta from current to the smoothed value, or 0 on the first update.
   */
  Update(_camera, current, _deltaTime, localElapsedTime)
  {
    if (localElapsedTime <= 0)
    {
      this._lastValue = current;
      return 0;
    }
    this._lastValue += (current - this._lastValue) * this.dampingFactor;
    return this._lastValue - current;
  }
}
