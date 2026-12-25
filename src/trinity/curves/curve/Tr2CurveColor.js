// Source: trinity/trinity/Curves/Tr2CurveColor.h
// Source: trinity/trinity/Curves/Tr2CurveColor.cpp
import { exposure as be } from "#be";
import { color } from "#math/color";
import { vec4 } from "#math/vec4";
import { ITriColorFunction, ITriFunction, ITriCurveLength } from "#blue";
import { meta, type } from "#schema";
import { Tr2CurveInterpolation, Tr2CurveTangentType } from "../enums.js";
import { Tr2CurveScalar } from "./Tr2CurveScalar.js";
import { ITr2SampledCurve } from "../ITr2SampledCurve.js";


const CLAMP_MIN = vec4.create();

/**
 * Color curve composed of four independent scalar curves for r, g, b and a,
 * sampled at time minus timeOffset; an empty alpha curve yields 1, and the
 * result is converted to gamma space when srgbOutput is set.
 * JavaScript combines native time overloads as seconds-first calls with output last.
 */
@be.define({
  name: "Tr2CurveColor",
  // Tr2CurveColor.h:10-13 (trinity a0d47196): the C++ base list, in Carbon's order.
  inherit: [ ITriCurveLength, ITriColorFunction, ITr2SampledCurve ],
  // Tr2CurveColor_Blue.cpp:10-86 (trinity a0d47196), in Carbon's order.
  interfaces: [ ITriColorFunction, ITriFunction, ITriCurveLength, ITr2SampledCurve ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "srgbOutput", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "r", be.READ | be.PERSIST ],
    [ be.ATTR, "g", be.READ | be.PERSIST ],
    [ be.ATTR, "b", be.READ | be.PERSIST ],
    [ be.ATTR, "a", be.READ | be.PERSIST ],
    [ be.ATTR, "timeOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ],
    [ be.METHOD, "AddKey", be.WRAP_OPTIONAL_ARGS, 4 ],
    [ be.METHOD, "SetExtrapolation", be.WRAP ]
  ]
})
@meta.ui({
  icon: "tree/tricolor.png"
})
export class Tr2CurveColor extends ITriCurveLength
{
  /**
   * Name identifying this composite color curve (native std::string m_name).
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Requests gamma-space conversion of the sampled linear color (native bool m_srgbOutput).
   * @type {boolean}
   */
  @type.boolean
  srgbOutput = false;

  /**
   * Owned scalar curve supplying the red component (native PTr2CurveScalar m_r).
   * @type {Tr2CurveScalar}
   */
  @type.object.embed("Tr2CurveScalar")
  r = new Tr2CurveScalar();

  /**
   * Owned scalar curve supplying the green component (native PTr2CurveScalar m_g).
   * @type {Tr2CurveScalar}
   */
  @type.object.embed("Tr2CurveScalar")
  g = new Tr2CurveScalar();

  /**
   * Owned scalar curve supplying the blue component (native PTr2CurveScalar m_b).
   * @type {Tr2CurveScalar}
   */
  @type.object.embed("Tr2CurveScalar")
  b = new Tr2CurveScalar();

  /**
   * Owned scalar curve supplying alpha; the parent substitutes alpha one when this curve is empty (native PTr2CurveScalar m_a).
   * @type {Tr2CurveScalar}
   */
  @type.object.embed("Tr2CurveScalar")
  a = new Tr2CurveScalar();

  /**
   * Seconds subtracted from sample time before evaluating component curves (native float m_timeOffset).
   * @type {number}
   */
  @type.float32
  timeOffset = 0;

  /**
   * RGBA color cached by the last Update or UpdateValue call (native Color m_currentValue).
   * @type {Float32Array}
   */
  @type.color
  currentValue = color.createLinear();

  /**
   * Updates the cached color value by updating each scalar component curve.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    const t = time - this.timeOffset;
    this.currentValue[0] = this.r.Update(t);
    this.currentValue[1] = this.g.Update(t);
    this.currentValue[2] = this.b.Update(t);
    this.currentValue[3] = this.a.Update(t);
    if (this.a.IsEmpty()) this.currentValue[3] = 1;
    if (this.srgbOutput)
    {
      // Bug (Tr2CurveColor.cpp:33-36; Carbon known defect CE-288): no clamp at 0 before the gamma conversion, which
      // _ToOutput applies (cpp:65-73), so a negative channel is NaN here and 0 through GetValue/SampleValue.
      color.linearToGamma(this.currentValue, this.currentValue);
    }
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
    return vec4.copy(out, this.currentValue);
  }

  /**
   * Gets the color value at `time` into `out`: Carbon's GetValueAt(Color*, double) over GetValue, whose sRGB
   * conversion is _ToOutput.
   * Carbon: Tr2CurveColor::GetValueAt (trinity/trinity/Curves/Tr2CurveColor.cpp:100-104) and GetValue (:46-50),
   * trinity a0d47196
   *
   * @adapted takes the time first and the output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  GetValueAt(time, out)
  {
    const t = time - this.timeOffset;
    out[0] = this.r.GetValue(t);
    out[1] = this.g.GetValue(t);
    out[2] = this.b.GetValue(t);
    out[3] = this.a.IsEmpty() ? 1 : this.a.GetValue(t);
    return this._ToOutput(out);
  }

  /**
   * The value at time, like GetValue, but looking each channel's keys up from the caller's segment caches (see
   * Tr2CurveScalar.SampleValue__SegmentCache).
   * Carbon: Tr2CurveColor::SampleValue (trinity/trinity/Curves/Tr2CurveColor.cpp:53-62, trinity a0d47196)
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
    const t = time - this.timeOffset;
    out[0] = this.r.SampleValue__SegmentCache(t, segmentCaches, 0);
    out[1] = this.g.SampleValue__SegmentCache(t, segmentCaches, 1);
    out[2] = this.b.SampleValue__SegmentCache(t, segmentCaches, 2);
    out[3] = this.a.IsEmpty() ? 1 : this.a.SampleValue__SegmentCache(t, segmentCaches, 3);
    return this._ToOutput(out);
  }

  /**
   * Channel values sampled at one time, converted to sRGB if srgbOutput is set: each channel clamped at zero, then
   * linear to gamma.
   * Carbon: Tr2CurveColor::ToOutput (trinity/trinity/Curves/Tr2CurveColor.cpp:65-76, trinity a0d47196)
   *
   * @adapted converts the caller's color in place and returns it, where Carbon takes and returns a Color by value.
   * @param {Float32Array} value The sampled color.
   * @returns {Float32Array} The same color.
   * @carbon
   */
  _ToOutput(value)
  {
    if (this.srgbOutput)
    {
      vec4.zero(CLAMP_MIN);
      vec4.max(value, value, CLAMP_MIN);
      color.linearToGamma(value, value);
    }
    return value;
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
    return Math.max(this.r.Length(), this.g.Length(), this.b.Length(), this.a.Length());
  }

  /**
   * Gets the color value at `time` into `out`.
   *
   * @adapted JavaScript has no by-value structs: writes the caller's `out` where Carbon returns a Color by value.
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
   * Adds one color key by adding matching scalar keys to each component curve.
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
    this.r.AddKey(time, value[0], interpolation, leftTangent ? leftTangent[0] : 0, useRightTangent ? rightTangent[0] : 0, tangentType);
    this.g.AddKey(time, value[1], interpolation, leftTangent ? leftTangent[1] : 0, useRightTangent ? rightTangent[1] : 0, tangentType);
    this.b.AddKey(time, value[2], interpolation, leftTangent ? leftTangent[2] : 0, useRightTangent ? rightTangent[2] : 0, tangentType);
    this.a.AddKey(time, value[3], interpolation, leftTangent ? leftTangent[3] : 0, useRightTangent ? rightTangent[3] : 0, tangentType);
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
    this.r.SetExtrapolation(extrapolation);
    this.g.SetExtrapolation(extrapolation);
    this.b.SetExtrapolation(extrapolation);
    this.a.SetExtrapolation(extrapolation);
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
   * @delegates ITriColorFunction#Update__Ticks
   */
  Update__Ticks(time, out)
  {
    return ITriColorFunction.prototype.Update__Ticks.call(this, time, out);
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
   * @delegates ITriColorFunction#GetValueAt__Ticks
   */
  GetValueAt__Ticks(time, out)
  {
    return ITriColorFunction.prototype.GetValueAt__Ticks.call(this, time, out);
  }

  /**
   * Retains Carbon's optional, empty reset operation.
   * Native signature: void Reset() {}.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITriColorFunction#Reset
   */
  Reset()
  {
    return ITriColorFunction.prototype.Reset.call(this);
  }
}

// Native exposure ends at this concrete table (Tr2CurveColor_Blue.cpp).
