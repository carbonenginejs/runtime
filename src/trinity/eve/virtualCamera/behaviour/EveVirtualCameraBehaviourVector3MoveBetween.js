// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { INotify } from "#blue";
import { EveVirtualCameraBehaviourVector3Base } from "./EveVirtualCameraBehaviourVector3Base.js";


/**
 * Vector3 behaviour that sweeps the camera value from one authored endpoint to
 * another across the animation timeline.
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3MoveBetween",
  // EveVirtualCameraBehaviour.h:167-168: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourVector3Base ],
  // EveVirtualCameraBehaviour_Blue.cpp:97-104, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "start", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "end", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "interpolationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "proportional", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "world", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveVirtualCameraBehaviourVector3Base
})
export class EveVirtualCameraBehaviourVector3MoveBetween extends EveVirtualCameraBehaviourVector3Base
{
  /** m_end (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  end = vec3.create();

  /** m_proportional (bool) [READWRITE, PERSIST] */
  @type.boolean
  proportional = false;

  /** m_world (bool) [READWRITE, PERSIST] */
  @type.boolean
  world = true;

  /** m_interpolationCurve (Tr2CurveScalarPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2CurveScalar")
  interpolationCurve = null;

  /** m_start (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  start = vec3.create();

  /**
   * Creates the default linear 0-to-1 interpolation curve and names the
   * behaviour "Move Between".
   */
  constructor()
  {
    super();
    this.interpolationCurve = EveVirtualCameraBehaviourVector3Base.createEaseCurve();
    this.SetName("Move Between");
  }

  /**
   * Sets the behaviour name and renames the owned interpolation curve to match.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:271-274
   *
   * @implemented
   * @carbon
   * @param {*} name The new name, converted to a string.
   */
  SetName(name)
  {
    super.SetName(name);
    this.interpolationCurve.SetName(`${this.name} - Interpolation Curve`);
  }

  /**
   * Returns the point interpolated from start to end by the interpolation curve
   * at normalized timeline time; both endpoints are multiplied by the anchor
   * radius when proportional is set and yawed into the anchor's heading when
   * world is false, and end is returned directly when the timeline has zero
   * length.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:277-305
   *
   * @adapted gl-matrix writes the output vector and the existing anchor-rotation helper supplies the native rotation.
   * @carbon
   * @param {EveVirtualCamera} camera Supplies the timeline length that normalizes the local time.
   * @param {vec3} _current The running value; unused.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {number} localElapsedTime The camera's local elapsed time in seconds.
   * @param {vec3} _anchorPosition The anchor centre; unused.
   * @param {number} anchorRadius The anchor radius, applied when proportional is set.
   * @param {vec3} anchorForwardDirection The anchor forward direction, used when world is false.
   * @param {vec3} out Receives the interpolated point.
   * @returns {vec3} `out`.
   */
  Update(camera, _current, _deltaTime, localElapsedTime, _anchorPosition, anchorRadius, anchorForwardDirection, out)
  {
    const duration = camera.GetAnimationTimelineLength();
    if (duration === 0)
    {
      return vec3.copy(out, this.end);
    }
    const start = vec3.clone(this.start);
    const end = vec3.clone(this.end);
    if (this.proportional)
    {
      vec3.scale(start, start, anchorRadius);
      vec3.scale(end, end, anchorRadius);
    }
    if (!this.world)
    {
      EveVirtualCameraBehaviourVector3Base.rotateVectorWithAnchor(start, start, anchorForwardDirection);
      EveVirtualCameraBehaviourVector3Base.rotateVectorWithAnchor(end, end, anchorForwardDirection);
    }
    const time = localElapsedTime / duration;
    const amount = this.interpolationCurve ? this.interpolationCurve.GetValue(time) : time;
    return vec3.lerp(out, start, end, amount);
  }
}
