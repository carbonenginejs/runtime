// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { INotify } from "#blue";
import { EveVirtualCameraBehaviourVector3Base } from "./EveVirtualCameraBehaviourVector3Base.js";


/**
 * Vector3 behaviour that lags the camera position or point of interest behind
 * its target, giving a smooth follow with no overshoot.
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3Damping",
  // EveVirtualCameraBehaviour.h:335-336: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourVector3Base ],
  // EveVirtualCameraBehaviour_Blue.cpp:204-207, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "m_dampingRatio", be.READWRITE | be.PERSIST, "dampingRatio" ]
  ],
  chainTo: EveVirtualCameraBehaviourVector3Base
})
export class EveVirtualCameraBehaviourVector3Damping extends EveVirtualCameraBehaviourVector3Base
{
  /** m_dampingRatio; Carbon exposes the member name itself (EveVirtualCameraBehaviour_Blue.cpp:206). */


  @type.float32
  @meta.ui({
    min: 0,
    max: 1
  })
  dampingRatio = 1;

  /** @carbon */
  _lastPosition = vec3.create();

  /**
   * Names the behaviour "Damping"; the default ratio of 1 follows the input
   * exactly.
   */
  constructor()
  {
    super();
    this.name = "Damping";
  }

  /**
   * Lerps the retained position towards the incoming one by dampingRatio and
   * returns the offset from the incoming position to that smoothed one; the
   * first update (local time at or below zero) seeds the retained position and
   * returns zero.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {EveVirtualCamera} _camera The camera; unused.
   * @param {vec3} current The running position to smooth towards.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {number} localElapsedTime The camera's local elapsed time in seconds; at or below zero it seeds the retained position.
   * @param {vec3} _anchorPosition The anchor centre; unused.
   * @param {number} _anchorRadius The anchor radius; unused.
   * @param {vec3} _anchorForwardDirection The anchor forward direction; unused.
   * @param {vec3} out Receives the offset.
   * @returns {vec3} `out`.
   */
  Update(_camera, current, _deltaTime, localElapsedTime, _anchorPosition, _anchorRadius, _anchorForwardDirection, out)
  {
    if (localElapsedTime <= 0)
    {
      vec3.copy(this._lastPosition, current);
      return vec3.zero(out);
    }
    vec3.lerp(this._lastPosition, this._lastPosition, current, this.dampingRatio);
    return vec3.subtract(out, this._lastPosition, current);
  }
}
