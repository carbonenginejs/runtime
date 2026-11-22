// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { INotify } from "#blue";
import { EveVirtualCameraBehaviourVector3MoveForward } from "./EveVirtualCameraBehaviourVector3MoveForward.js";


/**
 * Vector3 behaviour that displaces the camera along its own up axis by a
 * curve-shaped distance.
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3MoveUp",
  // EveVirtualCameraBehaviour.h:291-292: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourVector3MoveForward ],
  // EveVirtualCameraBehaviour_Blue.cpp:175-177, in Carbon's order.
  interfaces: [ INotify ],
  members: [],
  chainTo: EveVirtualCameraBehaviourVector3MoveForward
})
export class EveVirtualCameraBehaviourVector3MoveUp extends EveVirtualCameraBehaviourVector3MoveForward
{
  /**
   * Names the behaviour "Move Up" and inherits the forward variant's scale curve
   * setup.
   */
  constructor()
  {
    super("Move Up");
  }

  /**
   * Returns the camera's up direction scaled by the current distance; the up
   * axis already includes the camera roll.
   *
   * @adapted
   * @carbon
   */

  Update(camera, _current, _deltaTime, localElapsedTime, _anchorPosition, anchorRadius, _anchorForwardDirection, out)
  {
    return vec3.scale(out, camera.GetUpDirection(out), this.GetCurrentValue(camera, localElapsedTime, anchorRadius));
  }
}
