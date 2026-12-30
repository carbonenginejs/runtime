// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { INotify } from "#blue";
import { EveVirtualCameraBehaviourVector3Base } from "./EveVirtualCameraBehaviourVector3Base.js";


/**
 * Vector3 behaviour that places the camera on a horizontal circle about the
 * anchor, sweeping from a start to an end angle over the timeline.
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3Orbit",
  // EveVirtualCameraBehaviour.h:217-218: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourVector3Base ],
  // EveVirtualCameraBehaviour_Blue.cpp:129-138, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "start", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "end", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distanceScalarCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "orbitCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "proportional", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "world", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveVirtualCameraBehaviourVector3Base
})
export class EveVirtualCameraBehaviourVector3Orbit extends EveVirtualCameraBehaviourVector3Base
{
  /** m_orbitCurve (Tr2CurveScalarPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2CurveScalar")
  orbitCurve = null;

  /** m_distanceScalarCurve (Tr2CurveScalarPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2CurveScalar")
  distanceScalarCurve = null;

  /** m_end (float) [READWRITE, PERSIST] */
  @type.float32
  end = 180;

  /** m_proportional (bool) [READWRITE, PERSIST] */
  @type.boolean
  proportional = true;

  /** m_world (bool) [READWRITE, PERSIST] */
  @type.boolean
  world = false;


  /** m_start (float) [READWRITE, NOTIFY, PERSIST] */
  @type.float32
  start = 0;

  /** m_distance (float) [READWRITE, PERSIST] */
  @type.float32
  distance = 1;

  /**
   * Creates the default constant distance-scalar curve and linear 0-to-1 orbit
   * curve, and names the behaviour "Orbit".
   */
  constructor()
  {
    super();
    this.distanceScalarCurve = EveVirtualCameraBehaviourVector3Base.createConstantCurve(1);
    this.orbitCurve = EveVirtualCameraBehaviourVector3Base.createEaseCurve();
    this.SetName("Orbit");
  }

  /**
   * Sets the behaviour name and renames both owned curves to match.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:364-368
   *
   * @implemented
   * @carbon
   * @param {*} name The new name, converted to a string.
   */
  SetName(name)
  {
    super.SetName(name);
    this.distanceScalarCurve.SetName(`${this.name} - Distance Scalar Curve`);
    this.orbitCurve.SetName(`${this.name} - Orbit Curve`);
  }

  /**
   * Returns the offset onto the orbit circle: world +Z, or the anchor's
   * horizontal forward direction when world is false, rotated about world up by
   * the start-to-end angle (degrees) reached by the orbit curve at normalized
   * timeline time, then scaled by distance, by the anchor radius when
   * proportional, and by the distance scalar curve.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:371-404
   *
   * @adapted gl-matrix writes the output vector. Carbon retains the normalized zero direction; glMatrix arithmetic parity remains pending.
   * @carbon
   * @param {EveVirtualCamera} camera Supplies the timeline length that normalizes the local time.
   * @param {vec3} _current The running value; unused.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {number} localElapsedTime The camera's local elapsed time in seconds.
   * @param {vec3} _anchorPosition The anchor centre; unused.
   * @param {number} anchorRadius The anchor radius, applied when proportional is set.
   * @param {vec3} anchorForwardDirection The anchor forward direction, used when world is false.
   * @param {vec3} out Receives the offset.
   * @returns {vec3} `out`.
   */
  Update(camera, _current, _deltaTime, localElapsedTime, _anchorPosition, anchorRadius, anchorForwardDirection, out)
  {
    const duration = camera.GetAnimationTimelineLength();
    const time = localElapsedTime / duration;
    if (this.world)
    {
      vec3.set(out, 0, 0, 1);
    }
    else
    {
      vec3.set(out, anchorForwardDirection[0], 0, anchorForwardDirection[2]);
      vec3.normalize(out, out);
    }
    const amount = this.orbitCurve ? this.orbitCurve.GetValue(time) : time;
    const angle = (this.start + (this.end - this.start) * amount) * Math.PI / 180;
    vec3.applyQuaternion(out, out, quat.setAxisAngle(quat.create(), vec3.fromValues(0, 1, 0), angle));
    let range = this.distance;
    if (this.proportional)
    {
      range *= anchorRadius;
    }
    if (this.distanceScalarCurve) range *= this.distanceScalarCurve.GetValue(time);
    return vec3.scale(out, out, range);
  }
}
