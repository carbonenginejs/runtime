// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { INotify } from "#blue";
import { EveVirtualCameraBehaviourVector3MoveForward } from "./EveVirtualCameraBehaviourVector3MoveForward.js";


/**
 * Vector3 behaviour that displaces the camera sideways along its own right axis
 * by a curve-shaped distance.
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3MoveRight",
  // EveVirtualCameraBehaviour.h:274-275: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourVector3MoveForward ],
  // EveVirtualCameraBehaviour_Blue.cpp:163-165, in Carbon's order.
  interfaces: [ INotify ],
  members: [],
  chainTo: EveVirtualCameraBehaviourVector3MoveForward
})
export class EveVirtualCameraBehaviourVector3MoveRight extends EveVirtualCameraBehaviourVector3MoveForward
{
  /**
   * Names the behaviour "Move Right" and inherits the forward variant's scale
   * curve setup.
   */
  constructor()
  {
    super("Move Right");
  }

  /**
   * Returns the camera's right direction scaled by the current distance.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {EveVirtualCamera} camera Supplies the right direction and the timeline length.
   * @param {vec3} _current The running value; unused.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {number} localElapsedTime The camera's local elapsed time in seconds.
   * @param {vec3} _anchorPosition The anchor centre; unused.
   * @param {number} anchorRadius The anchor radius, applied when proportional is set.
   * @param {vec3} _anchorForwardDirection The anchor forward direction; unused.
   * @param {vec3} out Receives the offset.
   * @returns {vec3} `out`.
   */
  Update(camera, _current, _deltaTime, localElapsedTime, _anchorPosition, anchorRadius, _anchorForwardDirection, out)
  {
    return vec3.scale(out, camera.GetRightDirection(out), this.GetCurrentValue(camera, localElapsedTime, anchorRadius));
  }
}
