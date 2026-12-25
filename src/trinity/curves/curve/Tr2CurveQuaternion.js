// Source: trinity/trinity/Curves/Tr2CurveQuaternion.h
// Source: trinity/trinity/Curves/Tr2CurveQuaternion.cpp
import { exposure as be } from "#be";
import { ITriQuaternionFunction, ITriCurveLength, ITriFunction } from "#blue";
import { quat } from "#math/quat";
import { meta, type } from "#schema";
import { Tr2CurveExtrapolation, Tr2CurveInterpolation } from "../enums.js";
import { Tr2CurveQuaternionKey } from "../key/Tr2CurveQuaternionKey.js";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { ITr2SampledCurve } from "../ITr2SampledCurve.js";
import { findCurveSegment } from "./tr2CurveSegmentSearch.js";


/**
 * Keyed quaternion curve evaluated in seconds, with per-key interpolation and
 * independent extrapolation modes before the first and after the last key.
 * JavaScript keeps time-first output-buffer calls instead of native output-first overloads.
 */
@be.define({
  name: "Tr2CurveQuaternion",
  // Tr2CurveQuaternion.h:24-27 (trinity a0d47196): the C++ base list, in Carbon's order.
  inherit: [ ITriQuaternionFunction, ITriCurveLength, ITr2SampledCurve ],
  // Tr2CurveQuaternion_Blue.cpp:14-76 (trinity a0d47196), in Carbon's order.
  interfaces: [ ITriQuaternionFunction, ITriFunction, ITriCurveLength, ITr2SampledCurve ],
  members: [
    [ be.ATTR, "keys", be.READ | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.ATTR_CHOOSER, "extrapolationBefore", be.ENUM | be.READWRITE | be.PERSIST, "trinity.Tr2CurveExtrapolation" ],
    [ be.ATTR_CHOOSER, "extrapolationAfter", be.ENUM | be.READWRITE | be.PERSIST, "trinity.Tr2CurveExtrapolation" ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ],
    [ be.METHOD, "OnKeysChanged", be.WRAP ],
    [ be.METHOD, "AddKey", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "SetExtrapolation", be.WRAP ]
  ]
})
@meta.ui({
  icon: "tree/trirotationcurve.png",
  deprecated: true
})
export class Tr2CurveQuaternion extends ITriQuaternionFunction
{
  /**
   * Quaternion key records containing time, rotation, identifier and interpolation mode.
   * @type {Tr2CurveQuaternionKey[]}
   */
  @type.structList("Tr2CurveQuaternionKey")
  keys = new BlueStructureList(Tr2CurveQuaternionKey);

  /**
   * Authored curve label stored as native std::string.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Cached sampled quaternion in native x, y, z, w component order.
   * @type {Float32Array}
   */
  @type.quat
  currentValue = quat.create();

  /**
   * Native Tr2CurveExtrapolation policy used before the first key.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Curves/Tr2CurveQuaternion_Blue.cpp:36); chooser Tr2CurveExtrapolationChooser (trinity/trinity/Curves/Tr2CurveScalar_Blue.cpp:38).
   */
  @type.int32
  @type.enum("trinity.Tr2CurveExtrapolation")
  extrapolationBefore = Tr2CurveExtrapolation.CLAMP;

  /**
   * Native Tr2CurveExtrapolation policy used after the last key.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Curves/Tr2CurveQuaternion_Blue.cpp:42); chooser Tr2CurveExtrapolationChooser (trinity/trinity/Curves/Tr2CurveScalar_Blue.cpp:38).
   */
  @type.int32
  @type.enum("trinity.Tr2CurveExtrapolation")
  extrapolationAfter = Tr2CurveExtrapolation.CLAMP;

  /**
   * m_lastSegment (mutable size_t, Tr2CurveQuaternion.h:72): the curve's own key segment cache.
   * A one-element holder, so SampleValue__SegmentCache can update it in place as Carbon's `size_t&`.
   * @type {number[]}
   * @carbon
   */
  _lastSegment = [ 0 ];

  /**
   * Updates the cached quaternion value for the supplied time.
   * Carbon: Tr2CurveQuaternion::UpdateValue (trinity/trinity/Curves/Tr2CurveQuaternion.cpp:37-40, trinity a0d47196)
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.SampleValue__SegmentCache(time, this._lastSegment, 0, this.currentValue);
  }

  /**
   * Updates the cached value and copies it into `out`.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned quaternion output.
   * @carbon
   */
  Update(time, out)
  {
    this.UpdateValue(time);
    return quat.copy(out, this.currentValue);
  }

  /**
   * Gets the quaternion value at `time` into `out`, looking keys up from the curve's own segment cache.
   * Carbon: Tr2CurveQuaternion::GetValueAt (trinity/trinity/Curves/Tr2CurveQuaternion.cpp:64-68, trinity a0d47196)
   *
   * @adapted takes the time first and the output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned quaternion output.
   * @carbon
   */
  GetValueAt(time, out)
  {
    return this.SampleValue__SegmentCache(time, this._lastSegment, 0, out);
  }

  /**
   * Returns the native identity quaternion derivative.
   *
   * @implemented
   * @param {number} _time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned quaternion output.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return quat.identity(out);
  }

  /**
   * Returns the native identity quaternion second derivative.
   *
   * @implemented
   * @param {number} _time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned quaternion output.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return quat.identity(out);
  }

  /**
   * Gets the last authored key time, or zero for an empty curve.
   *
   * @implemented
   * @returns {number} The curve result.
   * @carbon
   */
  Length()
  {
    return this.keys.length ? this.keys[this.keys.length - 1].time : 0;
  }

  /**
   * Gets the authored curve name.
   *
   * @returns {string} The curve result.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored curve name.
   *
   * @param {string} name Authored curve name.
   * @returns {void}
   */
  SetName(name)
  {
    this.name = name;
  }

  /**
   * Gets the quaternion value at `time` into `out`, looking keys up from the curve's own segment cache.
   * Carbon: Tr2CurveQuaternion::GetValue (trinity/trinity/Curves/Tr2CurveQuaternion.cpp:109-112, trinity a0d47196)
   *
   * @adapted writes the caller's `out` where Carbon returns the quaternion by value.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned quaternion output.
   */
  GetValue(time, out)
  {
    return this.SampleValue__SegmentCache(time, this._lastSegment, 0, out);
  }

  /**
   * The value at time as a Vector4, looking keys up from the caller's first segment cache.
   * Carbon: Tr2CurveQuaternion::SampleValue (trinity/trinity/Curves/Tr2CurveQuaternion.cpp:115-119, trinity a0d47196)
   *
   * @adapted writes the caller's vec4 and returns it, where Carbon returns a Vector4 by value.
   * @param {number} time Time in seconds.
   * @param {number[]} segmentCaches The caller's four key segment caches, updated in place.
   * @param {Float32Array} out Caller-owned Vector4.
   * @returns {Float32Array} The caller-owned Vector4.
   * @carbon
   */
  SampleValue(time, segmentCaches, out)
  {
    return this.SampleValue__SegmentCache(time, segmentCaches, 0, out);
  }

  /**
   * Borrows the live cached value; Carbon returns a quaternion value copy.
   *
   * @adapted JavaScript has no by-value structs: returns the cached quaternion itself where Carbon returns a copy.
   * @returns {Float32Array|number[]} The live cached quaternion storage.
   * @carbon
   */
  GetCurrentValue()
  {
    return this.currentValue;
  }

  /**
   * Sorts keys by authored time after key edits.
   *
   * @implemented
   * @returns {void}
   */
  OnKeysChanged()
  {
    this.keys.sort((a, b) => a.time - b.time);
  }

  /**
   * Adds a quaternion key and refreshes key ordering.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} value Curve parameter.
   * @param {number} [interpolation = Tr2CurveInterpolation.LINEAR] Curve parameter.
   * @returns {void}
   */
  AddKey(time, value, interpolation = Tr2CurveInterpolation.LINEAR)
  {
    const key = new Tr2CurveQuaternionKey();
    key.time = time;
    quat.copy(key.value, value);
    key.interpolation = interpolation;
    key.id = 0;
    this.keys.Append(key);
    this.OnKeysChanged();
  }

  /**
   * Sets both before and after extrapolation modes.
   *
   * @implemented
   * @param {number} extrapolation Curve parameter.
   * @returns {void}
   */
  SetExtrapolation(extrapolation)
  {
    this.extrapolationAfter = this.extrapolationBefore = extrapolation;
  }

  /**
   * Converts caller time into the authored key range according to extrapolation.
   * Fix (Tr2CurveQuaternion.cpp:164-200; Carbon known defect CE-417): Carbon divides by a zero-length key range (one
   * key, or every key at one time), so at that time 0/0 makes the local time NaN; ours answers the keys' time.
   *
   * @adapted JavaScript has no modf: the fraction is the quotient less its truncation, and 0 for an infinite quotient, as modf gives;
   *   fixes CE-417: a zero-length key range answers the keys' time.
   * @param {number} time Time in seconds.
   * @returns {number} The local time, narrowed to float.
   * @carbon
   */
  GetLocalTime(time)
  {
    if (!this.keys.length)
    {
      return 0;
    }
    const first = this.keys[0].time;
    const last = this.keys[this.keys.length - 1].time;
    const length = last - first;
    // Fix (Tr2CurveQuaternion.cpp:164-200; Carbon known defect CE-417): Carbon divides by the zero range.
    if (length === 0)
    {
      return Math.fround(first);
    }
    if (time < first)
    {
      const quotient = -(time - first) / length;
      const intPart = Math.trunc(quotient);
      let fracPart = quotient === intPart ? 0 : quotient - intPart;
      if (this.extrapolationBefore === Tr2CurveExtrapolation.CYCLE)
      {
        fracPart = 1 - fracPart;
      }
      else if (intPart % 2 !== 0)
      {
        fracPart = 1 - fracPart;
      }
      return Math.fround(fracPart * length + first);
    }
    if (time < last)
    {
      return Math.fround(time);
    }
    const quotient = (time - first) / length;
    const intPart = Math.trunc(quotient);
    let fracPart = quotient === intPart ? 0 : quotient - intPart;
    if (this.extrapolationAfter === Tr2CurveExtrapolation.MIRROR && intPart % 2 !== 0)
    {
      fracPart = 1 - fracPart;
    }
    return Math.fround(fracPart * length + first);
  }

  /**
   * The value at time, like GetValue, but looking keys up from the caller's segment cache rather than the curve's
   * own. For callers that sample the curve at times of their own (bindings with a time offset), so they and the
   * curve's own UpdateValue don't keep moving each other's cache.
   * Carbon: Tr2CurveQuaternion::SampleValue (trinity/trinity/Curves/Tr2CurveQuaternion.cpp:122-154, trinity a0d47196),
   * the `size_t& segmentCache` overload.
   *
   * @adapted Carbon's `size_t& segmentCache` is element `index` of the caller's cache array, updated in place, and the quaternion is written to the caller's `out` where Carbon returns it by value.
   * @param {number} time Time in seconds.
   * @param {number[]} segmentCaches The caller's segment cache array.
   * @param {number} index The element of segmentCaches that is this curve's cache.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned quaternion output.
   * @carbon
   */
  SampleValue__SegmentCache(time, segmentCaches, index, out)
  {
    const count = this.keys.length;
    if (!count)
    {
      return quat.identity(out);
    }
    const firstKey = this.keys[0];
    const lastKey = this.keys[count - 1];
    if (count === 1)
    {
      return quat.copy(out, firstKey.value);
    }
    if (this.extrapolationBefore === Tr2CurveExtrapolation.CLAMP && time <= firstKey.time)
    {
      return quat.copy(out, firstKey.value);
    }
    if (this.extrapolationAfter === Tr2CurveExtrapolation.CLAMP && time >= lastKey.time)
    {
      return quat.copy(out, lastKey.value);
    }
    const localTime = this.GetLocalTime(time);
    // Most frames land in the cached segment: check it here, without a call
    let i = segmentCaches[index];
    if (i + 1 >= count || localTime < this.keys[i].time || localTime >= this.keys[i + 1].time)
    {
      i = findCurveSegment(this.keys, localTime, segmentCaches, index);
    }
    return this.GetSegmentValue(out, localTime, this.keys[i], this.keys[i + 1]);
  }

  /**
   * Evaluates the value inside a key segment using the segment interpolation mode.
   * Fix (Tr2CurveQuaternion.cpp:211; Carbon known defect CE-417): Carbon divides by a zero-length segment (two keys at
   * one time), so the slerp factor is NaN or infinite and the quaternion NaN; ours answers the end key.
   *
   * @adapted JavaScript has no by-value structs: writes the caller's `out` where Carbon returns the quaternion by value;
   *   fixes CE-417: a zero-length segment answers its end key.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @param {number} time Time in seconds.
   * @param {Tr2CurveQuaternionKey} k0 Segment start key.
   * @param {Tr2CurveQuaternionKey} k1 Segment end key.
   * @returns {Float32Array|number[]} The caller-owned quaternion output.
   * @carbon
   */
  GetSegmentValue(out, time, k0, k1)
  {
    if (k0.interpolation === Tr2CurveInterpolation.CONSTANT)
    {
      return quat.copy(out, time === k1.time ? k1.value : k0.value);
    }
    // Fix (Tr2CurveQuaternion.cpp:211; Carbon known defect CE-417): Carbon divides by the zero-length segment.
    if (k1.time === k0.time)
    {
      return quat.copy(out, k1.value);
    }
    return quat.slerp(out, k0.value, k1.value, (time - k0.time) / (k1.time - k0.time));
  }

  /**
   * Class-local view of the native extrapolation chooser values.
   * @type {Object<string, number>}
   */
  static Tr2CurveExtrapolation = Tr2CurveExtrapolation;

}

// Native exposure ends at this concrete table (Tr2CurveQuaternion_Blue.cpp).
