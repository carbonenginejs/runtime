// Source: trinity/trinity/Curves/Tr2CurveVector3.h
// Source: trinity/trinity/Curves/Tr2CurveVector3.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { ITriFunction, ITriVectorFunction, ITriCurveLength } from "#blue";
import { meta, type } from "#schema";
import { Tr2CurveInterpolation, Tr2CurveTangentType } from "../enums.js";
import { Tr2CurveScalar } from "./Tr2CurveScalar.js";
import { ITr2SampledCurve } from "../ITr2SampledCurve.js";


/**
 * Three-component vector curve composed of independent scalar curves for x, y
 * and z; its length is the longest of the three.
 * JavaScript combines native time overloads as seconds-first calls with output last.
 */
@be.define({
  name: "Tr2CurveVector3",
  // Tr2CurveVector3.h:11-14 (trinity a0d47196): the C++ base list, in Carbon's order.
  inherit: [ ITriCurveLength, ITriVectorFunction, ITr2SampledCurve ],
  // Tr2CurveVector3_Blue.cpp:10-67 (trinity a0d47196), in Carbon's order.
  interfaces: [ ITriFunction, ITriVectorFunction, ITriCurveLength, ITr2SampledCurve ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "x", be.READ | be.PERSIST ],
    [ be.ATTR, "y", be.READ | be.PERSIST ],
    [ be.ATTR, "z", be.READ | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ],
    [ be.METHOD, "AddKey", be.WRAP_OPTIONAL_ARGS, 4 ],
    [ be.METHOD, "SetExtrapolation", be.WRAP ]
  ]
})
@meta.ui({
  icon: "tree/trivectorcurve.png"
})
export class Tr2CurveVector3 extends ITriCurveLength
{
  /**
   * Authored curve label stored as native std::string.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Owned scalar curve for the vector x component.
   * @type {Tr2CurveScalar}
   */
  @type.object.embed("Tr2CurveScalar")
  x = new Tr2CurveScalar();

  /**
   * Owned scalar curve for the vector y component.
   * @type {Tr2CurveScalar}
   */
  @type.object.embed("Tr2CurveScalar")
  y = new Tr2CurveScalar();

  /**
   * Owned scalar curve for the vector z component.
   * @type {Tr2CurveScalar}
   */
  @type.object.embed("Tr2CurveScalar")
  z = new Tr2CurveScalar();

  /**
   * Cached three-component vector assembled from the x, y and z scalar curves.
   * @type {Float32Array}
   */
  @type.vec3
  currentValue = vec3.create();

  /**
   * Updates the cached vector value by updating each scalar component curve.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.currentValue[0] = this.x.Update(time);
    this.currentValue[1] = this.y.Update(time);
    this.currentValue[2] = this.z.Update(time);
  }

  /**
   * Gets the longest scalar component curve length.
   *
   * @implemented
   * @returns {number} Longest scalar component length.
   * @carbon
   */
  Length()
  {
    return Math.max(this.x.Length(), this.y.Length(), this.z.Length());
  }

  /**
   * Gets the vector value at `time` into `out`.
   *
   * @adapted JavaScript has no by-value structs: writes the caller's `out` where Carbon returns a Vector3 by value.
   *   Forwards to GetValueAt, which holds Carbon's GetValue body.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output.
   * @returns {Float32Array|number[]} The caller-owned output.
   */
  GetValue(time, out)
  {
    return this.GetValueAt(time, out);
  }

  /**
   * The value at time, like GetValue, but looking each channel's keys up from the caller's segment caches (see
   * Tr2CurveScalar.SampleValue__SegmentCache).
   * Carbon: Tr2CurveVector3::SampleValue (trinity/trinity/Curves/Tr2CurveVector3.cpp:33-40, trinity a0d47196)
   *
   * @adapted writes the caller's vec4 and returns it, where Carbon returns a Vector4 by value.
   * @param {number} time Time in seconds.
   * @param {number[]} segmentCaches The caller's four key segment caches, one per channel, updated in place.
   * @param {Float32Array} out Caller-owned Vector4.
   * @returns {Float32Array} The caller-owned Vector4.
   * @carbon
   */
  SampleValue(time, segmentCaches, out)
  {
    out[0] = this.x.SampleValue__SegmentCache(time, segmentCaches, 0);
    out[1] = this.y.SampleValue__SegmentCache(time, segmentCaches, 1);
    out[2] = this.z.SampleValue__SegmentCache(time, segmentCaches, 2);
    out[3] = 0;
    return out;
  }

  /**
   * Adds one vector key by adding matching scalar keys to each component curve.
   * Native right-tangent selection is gated by left-tangent presence. JavaScript
   * also treats a missing right array as zero; right-only input remains ignored.
   *
   * @adapted Be::Optional has no JavaScript form: an omitted tangent array stands for unassigned, and an omitted right tangent is zero.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} value Authored component values.
   * @param {number} [interpolation = Tr2CurveInterpolation.HERMITE] Interpolation for the following segment.
   * @param {Float32Array|number[]} [leftTangent] Optional arriving component tangents.
   * @param {Float32Array|number[]} [rightTangent] Optional departing component tangents.
   * @param {number} [tangentType = Tr2CurveTangentType.AUTO_CLAMP] Scalar tangent-maintenance rule.
   * @returns {void}
   */
  AddKey(time, value, interpolation = Tr2CurveInterpolation.HERMITE, leftTangent, rightTangent, tangentType = Tr2CurveTangentType.AUTO_CLAMP)
  {
    const useRightTangent = !!leftTangent && !!rightTangent;
    this.x.AddKey(time, value[0], interpolation, leftTangent ? leftTangent[0] : 0, useRightTangent ? rightTangent[0] : 0, tangentType);
    this.y.AddKey(time, value[1], interpolation, leftTangent ? leftTangent[1] : 0, useRightTangent ? rightTangent[1] : 0, tangentType);
    this.z.AddKey(time, value[2], interpolation, leftTangent ? leftTangent[2] : 0, useRightTangent ? rightTangent[2] : 0, tangentType);
  }

  /**
   * Sets extrapolation on all scalar component curves.
   *
   * @implemented
   * @param {number} extrapolation Before and after extrapolation mode.
   * @returns {void}
   */
  SetExtrapolation(extrapolation)
  {
    this.x.SetExtrapolation(extrapolation);
    this.y.SetExtrapolation(extrapolation);
    this.z.SetExtrapolation(extrapolation);
  }

  /**
   * Updates the cached value and copies it into `out`.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. Fills the
   *   cached value through GetValueAt where Carbon assigns what GetValue returns.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  Update(time, out)
  {
    this.GetValueAt(time, this.currentValue);
    return vec3.copy(out, this.currentValue);
  }

  /**
   * Gets the vector value at `time` into `out`.
   *
   * @adapted Ours: time first and output last; writes in `out` what Carbon's GetValue returns by value.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  GetValueAt(time, out)
  {
    out[0] = this.x.GetValue(time);
    out[1] = this.y.GetValue(time);
    out[2] = this.z.GetValue(time);
    return out;
  }

  /**
   * Native derivative operation leaves the supplied output unchanged.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return out;
  }

  /**
   * Native second derivative leaves the supplied output unchanged.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return out;
  }

  /**
   * Native position interpolation leaves the supplied output unchanged.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  InterpolatedPosition(_time, out)
  {
    return out;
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
   * @delegates ITriVectorFunction#Update__Ticks
   */
  Update__Ticks(time, out)
  {
    return ITriVectorFunction.prototype.Update__Ticks.call(this, time, out);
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
   * @delegates ITriVectorFunction#GetValueAt__Ticks
   */
  GetValueAt__Ticks(time, out)
  {
    return ITriVectorFunction.prototype.GetValueAt__Ticks.call(this, time, out);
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
   * @delegates ITriVectorFunction#GetValueDotAt__Ticks
   */
  GetValueDotAt__Ticks(time, out)
  {
    return ITriVectorFunction.prototype.GetValueDotAt__Ticks.call(this, time, out);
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
   * @delegates ITriVectorFunction#GetValueDoubleDotAt__Ticks
   */
  GetValueDoubleDotAt__Ticks(time, out)
  {
    return ITriVectorFunction.prototype.GetValueDoubleDotAt__Ticks.call(this, time, out);
  }

  /**
   * Retains Carbon's optional, empty reset operation.
   * Native signature: void Reset() {}.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITriVectorFunction#Reset
   */
  Reset()
  {
    return ITriVectorFunction.prototype.Reset.call(this);
  }
}

// Native exposure ends at this concrete table (Tr2CurveVector3_Blue.cpp).
