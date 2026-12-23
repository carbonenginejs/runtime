// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { INotify } from "#blue";
import { EveVirtualCameraBehaviourVector3Base } from "./EveVirtualCameraBehaviourVector3Base.js";


/**
 * Vector3 behaviour that applies a fixed, time-independent displacement, either
 * in world space or in the anchor's yaw frame.
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3Offset",
  // EveVirtualCameraBehaviour.h:194-195: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourVector3Base ],
  // EveVirtualCameraBehaviour_Blue.cpp:114-119, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "proportional", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "world", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveVirtualCameraBehaviourVector3Base
})
export class EveVirtualCameraBehaviourVector3Offset extends EveVirtualCameraBehaviourVector3Base
{
  /** m_proportional (bool) [READWRITE, PERSIST] */
  @type.boolean
  proportional = true;

  /** m_world (bool) [READWRITE, PERSIST] */
  @type.boolean
  world = false;

  /** m_offset (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  offset = vec3.create();

  /**
   * Names the behaviour "Offset"; it owns no curves, so the offset is constant
   * over the timeline.
   */
  constructor()
  {
    super();
    this.name = "Offset";
  }

  /**
   * Returns the authored offset, yawed into the anchor's heading unless world is
   * set and multiplied by the anchor radius when proportional is set; it ignores
   * time and delta time entirely.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {EveVirtualCamera} _camera The camera; unused.
   * @param {vec3} _current The running value; unused.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {number} _localElapsedTime The local elapsed time; unused.
   * @param {vec3} _anchorPosition The anchor centre; unused.
   * @param {number} anchorRadius The anchor radius, applied when proportional is set.
   * @param {vec3} anchorForwardDirection The anchor forward direction, used when world is false.
   * @param {vec3} out Receives the offset.
   * @returns {vec3} `out`.
   */
  Update(_camera, _current, _deltaTime, _localElapsedTime, _anchorPosition, anchorRadius, anchorForwardDirection, out)
  {
    if (this.world)
    {
      vec3.copy(out, this.offset);
    }
    else
    {
      EveVirtualCameraBehaviourVector3Base.rotateVectorWithAnchor(out, this.offset, anchorForwardDirection);
    }
    if (this.proportional)
    {
      vec3.scale(out, out, anchorRadius);
    }
    return out;
  }
}
