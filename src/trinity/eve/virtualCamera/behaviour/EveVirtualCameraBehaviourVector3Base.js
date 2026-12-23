
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { IsMatch } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { Tr2CurveScalar } from "../../../curves/curve/Tr2CurveScalar.js";
import { Tr2CurveExtrapolation } from "../../../curves/enums.js";


/**
 * Base for the virtual camera behaviours that contribute a world-space vector3
 * offset to a camera's position or point of interest each update.
 *
 * @abstract
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3Base",
  abstract: true,
  // EveVirtualCameraBehaviour.h:136-137: the C++ base list, in Carbon's order.
  inherit: [ INotify ],
  // EveVirtualCameraBehaviour_Blue.cpp:83-86, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "active", be.READWRITE | be.PERSIST ]
  ]
})
export class EveVirtualCameraBehaviourVector3Base extends INotify
{
  /** m_active (bool) [READWRITE, PERSIST] */
  @type.boolean
  active = true;


  /** m_name (std::string) [READWRITE, NOTIFY, PERSIST] */
  @type.string
  name = "";

  /**
   * Returns the authored behaviour name shown in tooling.
   *
   * @implemented
   * @carbon
   * @returns {string} The behaviour name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the behaviour name, coercing to a string; subclasses override this to
   * rename the curves they own alongside it.
   *
   * @implemented
   * @carbon
   * @param {*} name The new name, converted to a string.
   */
  SetName(name)
  {
    this.name = String(name);
  }

  /**
   * Re-applies the current name after a field change, which propagates it to any
   * owned curves through the subclass SetName override.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; only "name" is handled.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "name")) this.SetName(this.name);
    return true;
  }

  /**
   * Reports whether the camera should evaluate this behaviour this update.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the behaviour is active.
   */
  IsActive()
  {
    return this.active;
  }

  /**
   * Builds the default scalar curve that holds a single value across normalized
   * time 0 to 1, used where a subclass wants an unshaped multiplier the author
   * can later edit.
   *
   * @param {number} [value=1] The value held at both keys.
   * @returns {Tr2CurveScalar} A new curve.
   */
  static createConstantCurve(value = 1)
  {
    const curve = new Tr2CurveScalar();
    curve.SetExtrapolation(Tr2CurveExtrapolation.LINEAR);
    curve.AddKey(0, value);
    curve.AddKey(1, value);
    return curve;
  }

  /**
   * Builds the default scalar curve ramping linearly from 0 to 1 across
   * normalized time, used as the starting interpolation shape for behaviours
   * that sweep between two values.
   *
   * @returns {Tr2CurveScalar} A new curve.
   */
  static createEaseCurve()
  {
    const curve = new Tr2CurveScalar();
    curve.SetExtrapolation(Tr2CurveExtrapolation.LINEAR);
    curve.AddKey(0, 0);
    curve.AddKey(1, 1);
    return curve;
  }

  /**
   * Uses Carbon's cross/angle rotation (EveVirtualCameraBehaviour.cpp:14-21).
   * A zero cross axis yields an identity matrix, including backward headings.
   * glMatrix normalization arithmetic and float rounding remain pending parity work.
   *
   * @param {vec3} out Receives the rotated vector.
   * @param {vec3} value The vector to rotate.
   * @param {vec3} anchorForwardDirection The anchor forward direction, flattened onto the horizontal plane.
   * @returns {vec3} `out`.
   */
  static rotateVectorWithAnchor(out, value, anchorForwardDirection)
  {
    const { vec3_0, vec3_1, vec3_2, quat_0, mat4_0 } = EveVirtualCameraBehaviourVector3Base.scratch;
    vec3.set(vec3_0, anchorForwardDirection[0], 0, anchorForwardDirection[2]);
    vec3.normalize(vec3_0, vec3_0);
    vec3.set(vec3_2, 0, 0, 1);
    vec3.cross(vec3_1, vec3_2, vec3_0);
    const angle = Math.acos(vec3.dot(vec3_0, vec3_2));
    // Carbon RotationQuaternion normalizes its axis; setAxisAngle requires that here.
    vec3.normalize(vec3_1, vec3_1);
    quat.setAxisAngle(quat_0, vec3_1, angle);
    mat4.fromQuat(mat4_0, quat_0);
    const length = vec3.length(value);
    vec3.normalize(out, value);
    vec3.transformMat4(out, out, mat4_0);
    return vec3.scale(out, out, length);
  }
  static scratch = {
    vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create(),
    quat_0: quat.create(), mat4_0: mat4.create()
  };
}

// Exact native Blue exposure: only these identities participate in loading.
