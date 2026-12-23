// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { INotify } from "#blue";
import { EveVirtualCameraBehaviourVector3Base } from "./EveVirtualCameraBehaviourVector3Base.js";


/**
 * Vector3 behaviour that displaces the camera along its own forward axis by a
 * curve-shaped distance, and the base for the sideways and vertical variants.
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3MoveForward",
  // EveVirtualCameraBehaviour.h:246-247: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourVector3Base ],
  // EveVirtualCameraBehaviour_Blue.cpp:148-153, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaleCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "proportional", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveVirtualCameraBehaviourVector3Base
})
export class EveVirtualCameraBehaviourVector3MoveForward extends EveVirtualCameraBehaviourVector3Base
{
  /** m_scaleCurve (Tr2CurveScalarPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2CurveScalar")
  scaleCurve = null;

  /** m_proportional (bool) [READWRITE, PERSIST] */
  @type.boolean
  proportional = true;

  /** m_value (float) [READWRITE, PERSIST] */
  @type.float32
  value = 0;

  /**
   * Creates the constant scale curve and applies the behaviour name, which the
   * axis subclasses supply.
   *
   * @param {string} [name="Move Forward"] The behaviour name.
   */
  constructor(name = "Move Forward")
  {
    super();
    this.scaleCurve = EveVirtualCameraBehaviourVector3Base.createConstantCurve(1);
    this.SetName(name);
  }

  /**
   * Sets the behaviour name and renames the owned scale curve to match.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:425-428
   *
   * @implemented
   * @carbon
   * @param {*} name The new name, converted to a string.
   */
  SetName(name)
  {
    super.SetName(name);
    this.scaleCurve.SetName(`${this.name} - Scale Curve`);
  }

  /**
   * Returns the camera's forward direction scaled by the current distance.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {EveVirtualCamera} camera Supplies the forward direction and the timeline length.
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
    return vec3.scale(out, camera.GetForwardDirection(out), this.GetCurrentValue(camera, localElapsedTime, anchorRadius));
  }

  /**
   * Evaluates the authored distance for this frame: value shaped by the scale
   * curve at normalized timeline time, multiplied by the anchor radius when
   * proportional is set so the move scales with the anchored object's size.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:436-447
   *
   * @implemented
   * @carbon
   * @param {EveVirtualCamera} camera Supplies the timeline length that normalizes the local time.
   * @param {number} localElapsedTime The camera's local elapsed time in seconds.
   * @param {number} anchorRadius The anchor radius, applied when proportional is set.
   * @returns {number} The distance for this frame.
   */
  GetCurrentValue(camera, localElapsedTime, anchorRadius)
  {
    let value = this.value;
    if (this.scaleCurve)
    {
      const duration = camera.GetAnimationTimelineLength();
      value *= this.scaleCurve.GetValue(localElapsedTime / duration);
    }
    if (this.proportional)
    {
      value *= anchorRadius;
    }
    return value;
  }
}
