// Source: trinity/trinity/Curves/Tr2CurveEulerRotation.h
// Source: trinity/trinity/Curves/Tr2CurveEulerRotation.cpp
// Source: trinity/trinity/Curves/Tr2CurveEulerRotation_Blue.cpp
import { exposure as be } from "#be";
import { fromYawPitchRollCarbon, quat } from "#math/quat";
import { ITriQuaternionFunction, ITriFunction, ITriCurveLength } from "#blue";
import { meta, type } from "#schema";
import { Tr2CurveInterpolation, Tr2CurveTangentType } from "../enums.js";
import { Tr2CurveScalar } from "./Tr2CurveScalar.js";
import { ITr2SampledCurve } from "../ITr2SampledCurve.js";


/**
 * Quaternion curve built from three scalar curves supplying yaw, pitch and roll
 * in radians.
 */
@be.define({
  name: "Tr2CurveEulerRotation",
  // Tr2CurveEulerRotation.h:11-14 (trinity a0d47196): the C++ base list, in Carbon's order.
  inherit: [ ITriCurveLength, ITriQuaternionFunction, ITr2SampledCurve ],
  // Tr2CurveEulerRotation_Blue.cpp:10-67 (trinity a0d47196), in Carbon's order.
  interfaces: [ ITriQuaternionFunction, ITriFunction, ITriCurveLength, ITr2SampledCurve ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "yaw", be.READ | be.PERSIST ],
    [ be.ATTR, "pitch", be.READ | be.PERSIST ],
    [ be.ATTR, "roll", be.READ | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ],
    [ be.METHOD, "AddKey", be.WRAP_OPTIONAL_ARGS, 4 ],
    [ be.METHOD, "SetExtrapolation", be.WRAP ]
  ]
})
@meta.ui({
  icon: "tree/trirotationcurve.png"
})
export class Tr2CurveEulerRotation extends ITriCurveLength
{
  /** Authored narrow-string name. */
  @type.string
  name = "";

  /** Owned yaw component curve in radians. */
  @type.object.embed("Tr2CurveScalar")
  yaw = new Tr2CurveScalar();

  /** Owned pitch component curve in radians. */
  @type.object.embed("Tr2CurveScalar")
  pitch = new Tr2CurveScalar();

  /** Owned roll component curve in radians. */
  @type.object.embed("Tr2CurveScalar")
  roll = new Tr2CurveScalar();

  /** Cached quaternion; exposed read-only without persistence. */
  @type.quat
  currentValue = quat.create();

  /**
   * Advances the cached quaternion using the existing seconds-based curve contract.
   *
   * @implemented
   * @param {number} time Source time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    const yaw = this.yaw.Update(time),
      pitch = this.pitch.Update(time),
      roll = this.roll.Update(time);
    fromYawPitchRollCarbon(this.currentValue, yaw, pitch, roll);
  }

  /**
   * Updates the cached value and copies it into caller-owned storage.
   *
   * @adapted JavaScript retains time-first seconds and an output buffer instead
   *   of Carbon's output-first Be::Time/double overloads.
   * @param {number} time Source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The same output buffer.
   * @carbon
   */
  Update(time, out)
  {
    this.GetValueAt(time, this.currentValue);
    return quat.copy(out, this.currentValue);
  }

  /**
   * Samples into caller-owned storage without changing the cached value.
   *
   * @adapted JavaScript retains time-first seconds and an output buffer instead
   *   of Carbon's output-first Be::Time/double overloads.
   * @param {number} time Source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The same output buffer.
   * @carbon
   */
  GetValueAt(time, out)
  {
    return fromYawPitchRollCarbon(out, this.yaw.GetValue(time), this.pitch.GetValue(time), this.roll.GetValue(time));
  }

  /**
   * Leaves the caller's derivative output unchanged, as Carbon does.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The unchanged output buffer.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return out;
  }

  /**
   * Leaves the caller's second-derivative output unchanged, as Carbon does.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The unchanged output buffer.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return out;
  }

  /**
   * Gets the longest scalar component duration.
   *
   * @implemented
   * @returns {number} Duration in seconds.
   * @carbon
   */
  Length()
  {
    return Math.max(this.yaw.Length(), this.pitch.Length(), this.roll.Length());
  }

  /**
   * Samples the quaternion at the supplied time.
   *
   * @adapted writes caller-owned storage instead of returning a native value copy.
   * @param {number} time Source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The same output buffer.
   */
  GetValue(time, out)
  {
    return this.GetValueAt(time, out);
  }

  /**
   * The value at time, like GetValue, but looking each channel's keys up from the caller's segment caches (see
   * Tr2CurveScalar.SampleValue__SegmentCache).
   * Carbon: Tr2CurveEulerRotation::SampleValue (trinity/trinity/Curves/Tr2CurveEulerRotation.cpp:37-44, trinity a0d47196)
   *
   * @adapted writes the caller's vec4 and returns it, where Carbon returns a Vector4 by value.
   * @param {number} time Source time in seconds.
   * @param {number[]} segmentCaches The caller's four key segment caches, one per channel, updated in place.
   * @param {Float32Array} out Caller-owned Vector4.
   * @returns {Float32Array} The caller-owned Vector4.
   * @carbon
   */
  SampleValue(time, segmentCaches, out)
  {
    const yaw = this.yaw.SampleValue__SegmentCache(time, segmentCaches, 0);
    const pitch = this.pitch.SampleValue__SegmentCache(time, segmentCaches, 1);
    const roll = this.roll.SampleValue__SegmentCache(time, segmentCaches, 2);
    return fromYawPitchRollCarbon(out, yaw, pitch, roll);
  }

  /**
   * Adds matching keys to the three scalar components.
   *
   * @adapted optional arrays represent native Optional<Vector3> values. The
   *   existing behavior ignores a right tangent when no left tangent is supplied
   *   (Carbon quirk, Tr2CurveEulerRotation.cpp:98-99); no key algorithm changes.
   * @param {number} time Key time in seconds.
   * @param {Float32Array|number[]} value Yaw, pitch and roll in radians.
   * @param {number} [interpolation=Tr2CurveInterpolation.HERMITE] Segment interpolation.
   * @param {Float32Array|number[]} [leftTangent] Incoming component tangents.
   * @param {Float32Array|number[]} [rightTangent] Outgoing component tangents.
   * @param {number} [tangentType=Tr2CurveTangentType.AUTO_CLAMP] Tangent policy.
   * @returns {void}
   */
  AddKey(time, value, interpolation = Tr2CurveInterpolation.HERMITE, leftTangent, rightTangent, tangentType = Tr2CurveTangentType.AUTO_CLAMP)
  {
    const useRightTangent = !!leftTangent && !!rightTangent;
    this.yaw.AddKey(time, value[0], interpolation, leftTangent ? leftTangent[0] : 0, useRightTangent ? rightTangent[0] : 0, tangentType);
    this.pitch.AddKey(time, value[1], interpolation, leftTangent ? leftTangent[1] : 0, useRightTangent ? rightTangent[1] : 0, tangentType);
    this.roll.AddKey(time, value[2], interpolation, leftTangent ? leftTangent[2] : 0, useRightTangent ? rightTangent[2] : 0, tangentType);
  }

  /**
   * Sets both extrapolation modes on all scalar components.
   *
   * @implemented
   * @param {number} extrapolation Native extrapolation enum value.
   * @returns {void}
   */
  SetExtrapolation(extrapolation)
  {
    this.yaw.SetExtrapolation(extrapolation);
    this.pitch.SetExtrapolation(extrapolation);
    this.roll.SetExtrapolation(extrapolation);
  }

  /**
   * Carbon's Update(Be::Time) overload. The shared body converts the ticks with TimeAsDouble and calls the
   * seconds overload, as Carbon's curves do; a class whose Be::Time body differs overrides it.
   * JavaScript cannot overload on argument type: Be::Time and double are both Numbers here
   * (blue/include/ITriFunction.h:65-124), so Carbon's Be::Time overload has its own name.
   *
   * @adapted The named tick overload converts Blue time to seconds before calling the existing value overload.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned value storage.
   * @returns {Float32Array} The Update result.
   * @carbon
   * @delegates ITriQuaternionFunction#Update__Ticks
   */
  Update__Ticks(time, out)
  {
    return ITriQuaternionFunction.prototype.Update__Ticks.call(this, time, out);
  }

  /**
   * Carbon's GetValueAt(Be::Time) overload. The shared body converts the ticks with TimeAsDouble and calls the
   * seconds overload, as Carbon's curves do; a class whose Be::Time body differs overrides it.
   * JavaScript cannot overload on argument type: Be::Time and double are both Numbers here
   * (blue/include/ITriFunction.h:65-124), so Carbon's Be::Time overload has its own name.
   *
   * @adapted The named tick overload converts Blue time to seconds before calling the existing value overload.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned value storage.
   * @returns {Float32Array} The GetValueAt result.
   * @carbon
   * @delegates ITriQuaternionFunction#GetValueAt__Ticks
   */
  GetValueAt__Ticks(time, out)
  {
    return ITriQuaternionFunction.prototype.GetValueAt__Ticks.call(this, time, out);
  }

  /**
   * Carbon's GetValueDotAt(Be::Time) overload. The shared body converts the ticks with TimeAsDouble and calls the
   * seconds overload, as Carbon's curves do; a class whose Be::Time body differs overrides it.
   * JavaScript cannot overload on argument type: Be::Time and double are both Numbers here
   * (blue/include/ITriFunction.h:65-124), so Carbon's Be::Time overload has its own name.
   *
   * @adapted The named tick overload converts Blue time to seconds before calling the existing value overload.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned value storage.
   * @returns {Float32Array} The GetValueDotAt result.
   * @carbon
   * @delegates ITriQuaternionFunction#GetValueDotAt__Ticks
   */
  GetValueDotAt__Ticks(time, out)
  {
    return ITriQuaternionFunction.prototype.GetValueDotAt__Ticks.call(this, time, out);
  }

  /**
   * Carbon's GetValueDoubleDotAt(Be::Time) overload. The shared body converts the ticks with TimeAsDouble and calls the
   * seconds overload, as Carbon's curves do; a class whose Be::Time body differs overrides it.
   * JavaScript cannot overload on argument type: Be::Time and double are both Numbers here
   * (blue/include/ITriFunction.h:65-124), so Carbon's Be::Time overload has its own name.
   *
   * @adapted The named tick overload converts Blue time to seconds before calling the existing value overload.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned value storage.
   * @returns {Float32Array} The GetValueDoubleDotAt result.
   * @carbon
   * @delegates ITriQuaternionFunction#GetValueDoubleDotAt__Ticks
   */
  GetValueDoubleDotAt__Ticks(time, out)
  {
    return ITriQuaternionFunction.prototype.GetValueDoubleDotAt__Ticks.call(this, time, out);
  }

  /**
   * Retains Carbon's optional, empty reset operation.
   * Native signature: void Reset() {}.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITriQuaternionFunction#Reset
   */
  Reset()
  {
    return ITriQuaternionFunction.prototype.Reset.call(this);
  }
}

// Native exposure ends at this concrete table; no inherited query-chain fallback.
