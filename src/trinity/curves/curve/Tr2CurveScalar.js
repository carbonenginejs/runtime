// Source: trinity/trinity/Curves/Tr2CurveScalar.h
// Source: trinity/trinity/Curves/Tr2CurveScalar.cpp
import { exposure as be } from "#be";
import { ITriScalarFunction, ITriCurveLength, ITriFunction } from "#blue";
import { meta, type } from "#schema";
import { num } from "#math/num";
import { Tr2CurveExtrapolation, Tr2CurveInterpolation, Tr2CurveTangentType } from "../enums.js";
import { Tr2CurveScalarKey } from "../key/Tr2CurveScalarKey.js";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { ITr2SampledCurve } from "../ITr2SampledCurve.js";
import { findCurveSegment } from "./tr2CurveSegmentSearch.js";


/**
 * Keyed scalar curve evaluated in seconds, with per-key constant, linear or
 * Hermite interpolation and independent clamp, linear, cycle or mirror
 * extrapolation before the first and after the last key.
 */
@be.define({
  name: "Tr2CurveScalar",
  // Tr2CurveScalar.h:93-96 (trinity a0d47196): the C++ base list, in Carbon's order.
  inherit: [ ITriScalarFunction, ITriCurveLength, ITr2SampledCurve ],
  // Tr2CurveScalar_Blue.cpp:62-166 (trinity a0d47196), in Carbon's order.
  interfaces: [ ITriScalarFunction, ITriFunction, ITriCurveLength, ITr2SampledCurve ],
  members: [
    [ be.ATTR, "keys", be.READ | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.ATTR_CHOOSER, "extrapolationBefore", be.ENUM | be.READWRITE | be.PERSIST, "trinity.Tr2CurveExtrapolation" ],
    [ be.ATTR_CHOOSER, "extrapolationAfter", be.ENUM | be.READWRITE | be.PERSIST, "trinity.Tr2CurveExtrapolation" ],
    [ be.ATTR, "timeOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "timeScale", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ],
    [ be.METHOD, "GetTangentAt", be.WRAP, "GetTangent" ],
    [ be.METHOD, "OnKeysChanged", be.WRAP ],
    [ be.METHOD, "GetTimeOffset", be.WRAP ],
    [ be.METHOD, "SetTimeOffset", be.WRAP ],
    [ be.METHOD, "GetTimeScale", be.WRAP ],
    [ be.METHOD, "SetTimeScale", be.WRAP ],
    [ be.METHOD, "AddKey", be.WRAP_OPTIONAL_ARGS, 4 ],
    [ be.METHOD, "SetExtrapolation", be.WRAP ]
  ]
})
@meta.ui({
  icon: "tree/triscalarcurve.png"
})
export class Tr2CurveScalar extends ITriScalarFunction
{
  /**
   * Computes an AUTO key's tangent as the time-weighted blend of the incoming
   * and outgoing secant slopes; a zero-length interval on either side
   * contributes a slope of 0.
   *
   * @implemented
   * @param {number} prevTime Curve parameter.
   * @param {number} prevValue Curve parameter.
   * @param {number} time Time in seconds.
   * @param {number} value Curve parameter.
   * @param {number} nextTime Curve parameter.
   * @param {number} nextValue Curve parameter.
   * @returns {number} The curve result.
   */
  static getAutoTangent(prevTime, prevValue, time, value, nextTime, nextValue)
  {
    let left = 0;
    if (time - prevTime > num.EPSILON)
    {
      left = (value - prevValue) / (time - prevTime);
    }
    let right = 0;
    if (nextTime - time > num.EPSILON)
    {
      right = (nextValue - value) / (nextTime - time);
    }
    // Carbon bug, kept (CE-233, Tr2CurveScalar.cpp:41): no guard when the neighbours share a time.
    const x = (time - prevTime) / (nextTime - prevTime);
    return left * (1 - x) + right * x;
  }

  /**
   * Computes an AUTO_CLAMP key's tangent, returning 0 at a local extremum so the
   * curve does not overshoot, and otherwise damping the through-slope by how
   * close the key sits to its neighbours.
   * Carbon spells the function GetAutoClamppedTangent, with two p (Tr2CurveScalar.cpp:47); the name is kept.
   *
   * @implemented
   * @param {number} prevTime Curve parameter.
   * @param {number} prevValue Curve parameter.
   * @param {number} _time Time in seconds.
   * @param {number} value Curve parameter.
   * @param {number} nextTime Curve parameter.
   * @param {number} nextValue Curve parameter.
   * @returns {number} The curve result.
   */
  static getAutoClamppedTangent(prevTime, prevValue, _time, value, nextTime, nextValue)
  {
    if (value < prevValue && value < nextValue || value > prevValue && value > nextValue)
    {
      return 0;
    }
    const valueDiff = Math.abs(prevValue - nextValue);
    if (valueDiff === 0)
    {
      return 0;
    }
    let keyDistance = Math.abs(value - prevValue) / valueDiff;
    keyDistance = num.min(1, num.min(keyDistance, 1 - keyDistance) * 6);
    // Carbon bug, kept (CE-233, Tr2CurveScalar.cpp:63-65): neighbours at one time give Infinity, then NaN at distance 0.
    return (nextValue - prevValue) / (nextTime - prevTime) * keyDistance;
  }

  /**
   * Evaluates one segment at a local time using the interpolation mode of its
   * left key; Hermite tangents are authored per unit time and scaled by the
   * segment length here.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @param {Tr2CurveScalarKey} k0 Segment start key.
   * @param {Tr2CurveScalarKey} k1 Segment end key.
   * @returns {number} The curve result.
   * @carbon
   */
  static getSegmentValue(time, k0, k1)
  {
    switch (k0.interpolation)
    {
      case Tr2CurveInterpolation.CONSTANT:
        return time === k1.time ? k1.value : k0.value;
      case Tr2CurveInterpolation.LINEAR:
        if (k1.time === k0.time)
        {
          return k1.value;
        }
        return k0.value + (k1.value - k0.value) * (time - k0.time) / (k1.time - k0.time);
      case Tr2CurveInterpolation.HERMITE:
        {
          const length = k1.time - k0.time;
          if (length === 0)
          {
            return k1.value;
          }
          const inTangent = k0.rightTangent * length;
          const outTangent = k1.leftTangent * length;

          const s = (time - k0.time) / length;
          const s2 = s * s;
          const s3 = s2 * s;

          const c2 = -2 * s3 + 3 * s2;
          const c1 = 1 - c2;
          const c4 = s3 - s2;
          const c3 = s + c4 - s2;

          return k0.value * c1 + k1.value * c2 + inTangent * c3 + outTangent * c4;
        }
      default:
        return 0;
    }
  }

  /**
   * Evaluates the slope of one segment at a local time; constant segments report
   * 0 and Hermite segments report the cubic derivative rescaled back to
   * per-unit-time.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @param {Tr2CurveScalarKey} k0 Segment start key.
   * @param {Tr2CurveScalarKey} k1 Segment end key.
   * @returns {number} The curve result.
   * @carbon
   */
  GetSegmentTangent(time, k0, k1)
  {
    switch (k0.interpolation)
    {
      case Tr2CurveInterpolation.CONSTANT:
        return 0;
      case Tr2CurveInterpolation.LINEAR:
        return (k1.value - k0.value) / (k1.time - k0.time);
      case Tr2CurveInterpolation.HERMITE:
        {
          const length = k1.time - k0.time;
          if (length === 0)
          {
            return k1.rightTangent;
          }
          const inTangent = k0.rightTangent * length;
          const outTangent = k1.leftTangent * length;

          const s = (time - k0.time) / length;
          const s2 = s * s;

          const m2s = 2 * s;

          const c1 = 6 * s2 - 6 * s;
          const c2 = -c1;
          const c4 = 3 * s2 - m2s;
          const c3 = c4 - m2s + 1;

          return (k0.value * c1 + k1.value * c2 + inTangent * c3 + outTangent * c4) / length;
        }
      default:
        return 0;
    }
  }

  /**
   * Folds a scaled time back into the [first, last] key range: CYCLE repeats the
   * range and MIRROR reflects it on alternate repeats, with a zero-length range
   * collapsing to the first key time.
   *
   * @param {number} scaledTime Curve parameter.
   * @param {number} first Curve parameter.
   * @param {number} last Curve parameter.
   * @param {number} extrapolationBefore Curve parameter.
   * @param {number} extrapolationAfter Curve parameter.
   * @returns {number} The curve result.
   */
  static getWrappedLocalTime(scaledTime, first, last, extrapolationBefore, extrapolationAfter)
  {
    const length = last - first;
    if (length === 0)
    {
      return first;
    }
    if (scaledTime < first)
    {
      const quotient = -(scaledTime - first) / length;
      const intPart = num.roundToZero(quotient);
      let fracPart = quotient - intPart;
      if (extrapolationBefore === Tr2CurveExtrapolation.CYCLE)
      {
        fracPart = 1 - fracPart;
      }
      else if (intPart % 2 !== 0)
      {
        fracPart = 1 - fracPart;
      }
      return fracPart * length + first;
    }
    if (scaledTime <= last)
    {
      return scaledTime;
    }
    const quotient = (scaledTime - first) / length;
    const intPart = num.roundToZero(quotient);
    let fracPart = quotient - intPart;
    if (extrapolationAfter === Tr2CurveExtrapolation.MIRROR && intPart % 2 !== 0)
    {
      fracPart = 1 - fracPart;
    }
    return fracPart * length + first;
  }

  /**
   * Scalar key records with time, value, tangents, identifier and interpolation settings.
   * @type {Tr2CurveScalarKey[]}
   */
  @type.structList("Tr2CurveScalarKey")
  keys = new BlueStructureList(Tr2CurveScalarKey);

  /**
   * Authored curve label stored as native std::string.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Offset subtracted after dividing incoming seconds by timeScale.
   * @type {number}
   */
  @type.float32
  timeOffset = 0;

  /**
   * Time divisor used by the native time / timeScale - timeOffset mapping.
   * @type {number}
   */
  @type.float32
  timeScale = 1;

  /**
   * Cached scalar produced by the most recent curve update.
   * @type {number}
   */
  @type.float32
  currentValue = 0;

  /**
   * Native Tr2CurveExtrapolation policy used before the first key.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Curves/Tr2CurveScalar_Blue.cpp:84); chooser Tr2CurveExtrapolationChooser (trinity/trinity/Curves/Tr2CurveScalar_Blue.cpp:38).
   */
  @type.int32
  @type.enum("trinity.Tr2CurveExtrapolation")
  extrapolationBefore = Tr2CurveExtrapolation.CLAMP;

  /**
   * Native Tr2CurveExtrapolation policy used after the last key.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Curves/Tr2CurveScalar_Blue.cpp:90); chooser Tr2CurveExtrapolationChooser (trinity/trinity/Curves/Tr2CurveScalar_Blue.cpp:38).
   */
  @type.int32
  @type.enum("trinity.Tr2CurveExtrapolation")
  extrapolationAfter = Tr2CurveExtrapolation.CLAMP;

  /**
   * m_lastSegment (mutable size_t, Tr2CurveScalar.h:162): the curve's own key segment cache.
   * A one-element holder, so SampleValue__SegmentCache can update it in place as Carbon's `size_t&`.
   * @type {number[]}
   * @carbon
   */
  _lastSegment = [ 0 ];

  /**
   * Updates the cached scalar value for the supplied time.
   * Carbon: Tr2CurveScalar::UpdateValue (trinity/trinity/Curves/Tr2CurveScalar.cpp:98-101, trinity a0d47196)
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.currentValue = this.SampleValue__SegmentCache(time, this._lastSegment, 0);
  }

  /**
   * Updates and returns the cached scalar value for the supplied time.
   * Carbon: Tr2CurveScalar::Update (trinity/trinity/Curves/Tr2CurveScalar.cpp:110-113, trinity a0d47196)
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} The curve result.
   * @carbon
   */
  Update(time)
  {
    this.currentValue = this.SampleValue__SegmentCache(time, this._lastSegment, 0);
    return this.currentValue;
  }

  /**
   * Gets the scalar value at the supplied time.
   * Carbon: Tr2CurveScalar::GetValueAt (trinity/trinity/Curves/Tr2CurveScalar.cpp:128-131, trinity a0d47196)
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} The curve result.
   * @carbon
   */
  GetValueAt(time)
  {
    return this.SampleValue__SegmentCache(time, this._lastSegment, 0);
  }

  /**
   * Sets the curve time scale used by `GetScaledTime`.
   *
   * @implemented
   * @param {number} scale Curve parameter.
   * @returns {void}
   * @carbon
   */
  ScaleTime(scale)
  {
    this.timeScale = scale;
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
   * @implemented
   * @returns {string} The curve result.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored curve name.
   *
   * @implemented
   * @param {string} name Authored curve name.
   * @returns {void}
   * @carbon
   */
  SetName(name)
  {
    this.name = name;
  }

  /**
   * Evaluates the scalar curve with Carbon extrapolation and interpolation rules, looking keys up from the curve's
   * own segment cache.
   * Carbon: Tr2CurveScalar::GetValue (trinity/trinity/Curves/Tr2CurveScalar.cpp:134-137, trinity a0d47196)
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} The curve result.
   */
  GetValue(time)
  {
    return this.SampleValue__SegmentCache(time, this._lastSegment, 0);
  }

  /**
   * The value at time in x of a Vector4, looking keys up from the caller's first segment cache.
   * Carbon: Tr2CurveScalar::SampleValue (trinity/trinity/Curves/Tr2CurveScalar.cpp:140-143, trinity a0d47196)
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
    out[0] = this.SampleValue__SegmentCache(time, segmentCaches, 0);
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;
    return out;
  }

  /**
   * The value at time, like GetValue, but looking keys up from the caller's segment cache rather than the curve's
   * own. For callers that sample the curve at times of their own (bindings with a time offset), so they and the
   * curve's own UpdateValue don't keep moving each other's cache.
   * Carbon: Tr2CurveScalar::SampleValue (trinity/trinity/Curves/Tr2CurveScalar.cpp:146-192, trinity a0d47196), the
   * `size_t& segmentCache` overload.
   *
   * @adapted Carbon's `size_t& segmentCache` is element `index` of the caller's cache array, updated in place.
   * @param {number} time Time in seconds.
   * @param {number[]} segmentCaches The caller's segment cache array.
   * @param {number} index The element of segmentCaches that is this curve's cache.
   * @returns {number} The curve result.
   * @carbon
   */
  SampleValue__SegmentCache(time, segmentCaches, index)
  {
    const count = this.keys.length;
    if (!count)
    {
      return 0;
    }
    const scaledTime = this.GetScaledTime(time);
    const firstKey = this.keys[0];
    const lastKey = this.keys[count - 1];
    if (this.extrapolationBefore === Tr2CurveExtrapolation.LINEAR && scaledTime < firstKey.time)
    {
      return firstKey.value - (firstKey.time - scaledTime) * firstKey.leftTangent;
    }
    if (this.extrapolationAfter === Tr2CurveExtrapolation.LINEAR && scaledTime > lastKey.time)
    {
      return lastKey.value + (scaledTime - lastKey.time) * lastKey.rightTangent;
    }
    if (count === 1)
    {
      return firstKey.value;
    }
    if (this.extrapolationBefore === Tr2CurveExtrapolation.CLAMP && scaledTime <= firstKey.time)
    {
      return firstKey.value;
    }
    if (this.extrapolationAfter === Tr2CurveExtrapolation.CLAMP && scaledTime >= lastKey.time)
    {
      return lastKey.value;
    }
    const localTime = this.GetLocalTime(time);
    // Most frames land in the cached segment: check it here, without a call
    let i = segmentCaches[index];
    if (i + 1 >= count || localTime < this.keys[i].time || localTime >= this.keys[i + 1].time)
    {
      i = findCurveSegment(this.keys, localTime, segmentCaches, index);
    }
    return Tr2CurveScalar.getSegmentValue(localTime, this.keys[i], this.keys[i + 1]);
  }

  /**
   * Evaluates the scalar tangent with Carbon extrapolation and interpolation rules.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} The curve result.
   */
  GetTangent(time)
  {
    const count = this.keys.length;
    if (!count)
    {
      return 0;
    }
    const scaledTime = this.GetScaledTime(time);
    const firstKey = this.keys[0];
    const lastKey = this.keys[count - 1];
    if (this.extrapolationBefore === Tr2CurveExtrapolation.LINEAR && scaledTime < firstKey.time)
    {
      return firstKey.leftTangent;
    }
    if (this.extrapolationAfter === Tr2CurveExtrapolation.LINEAR && scaledTime > lastKey.time)
    {
      return lastKey.rightTangent;
    }
    if (count === 1)
    {
      return firstKey.rightTangent;
    }
    if (this.extrapolationBefore === Tr2CurveExtrapolation.CLAMP && scaledTime <= firstKey.time)
    {
      return 0;
    }
    if (this.extrapolationAfter === Tr2CurveExtrapolation.CLAMP && scaledTime >= lastKey.time)
    {
      return 0;
    }
    const localTime = this.GetLocalTime(time);
    // Tr2CurveScalar.cpp:235-245 (trinity a0d47196): a scan of every segment, with no segment cache.
    for (let i = 0; i + 1 < count; ++i)
    {
      const k0 = this.keys[i];
      const k1 = this.keys[i + 1];
      if (localTime >= k0.time && localTime < k1.time)
      {
        return this.GetSegmentTangent(localTime, k0, k1);
      }
    }
    return this.GetSegmentTangent(localTime, this.keys[count - 2], this.keys[count - 1]);
  }

  /**
   * Carbon-compatible alias for `GetTangent`.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} The curve result.
   */
  GetTangentAt(time)
  {
    return this.GetTangent(time);
  }

  /**
   * Gets the last cached value.
   *
   * @implemented
   * @returns {number} The curve result.
   * @carbon
   */
  GetCurrentValue()
  {
    return this.currentValue;
  }

  /**
   * Gets the time offset applied by `GetScaledTime`.
   *
   * @implemented
   * @returns {number} The curve result.
   */
  GetTimeOffset()
  {
    return this.timeOffset;
  }

  /**
   * Sets the time offset applied by `GetScaledTime`.
   *
   * @implemented
   * @param {number} timeOffset Curve parameter.
   * @returns {void}
   */
  SetTimeOffset(timeOffset)
  {
    this.timeOffset = timeOffset;
  }

  /**
   * Gets the time scale applied by `GetScaledTime`.
   *
   * @implemented
   * @returns {number} The curve result.
   */
  GetTimeScale()
  {
    return this.timeScale;
  }

  /**
   * Sets the time scale applied by `GetScaledTime`.
   *
   * @implemented
   * @param {number} timeScale Curve parameter.
   * @returns {void}
   */
  SetTimeScale(timeScale)
  {
    this.timeScale = timeScale;
  }

  /**
   * Checks whether the curve has no authored keys.
   *
   * @implemented
   * @returns {boolean} Whether the curve has no keys.
   * @carbon
   */
  IsEmpty()
  {
    return this.keys.length === 0;
  }

  /**
   * Sorts keys and recomputes automatic tangents after key edits.
   *
   * @implemented
   * @returns {void}
   */
  OnKeysChanged()
  {
    this.keys.sort((a, b) => a.time - b.time);
    for (let i = 0; i < this.keys.length; i++)
    {
      const key = this.keys[i];
      switch (key.tangentType)
      {
        case Tr2CurveTangentType.AUTO_CLAMP:
          if (i === 0 || i + 1 === this.keys.length)
          {
            key.leftTangent = 0;
            key.rightTangent = 0;
          }
          else
          {
            const tangent = Tr2CurveScalar.getAutoClamppedTangent(this.keys[i - 1].time, this.keys[i - 1].value, key.time, key.value, this.keys[i + 1].time, this.keys[i + 1].value);
            key.leftTangent = tangent;
            key.rightTangent = tangent;
          }
          break;
        case Tr2CurveTangentType.AUTO:
          if (i === 0 || i + 1 === this.keys.length)
          {
            key.leftTangent = 0;
            key.rightTangent = 0;
          }
          else
          {
            const tangent = Tr2CurveScalar.getAutoTangent(this.keys[i - 1].time, this.keys[i - 1].value, key.time, key.value, this.keys[i + 1].time, this.keys[i + 1].value);
            key.leftTangent = tangent;
            key.rightTangent = tangent;
          }
          break;
        case Tr2CurveTangentType.FREE_JOINED:
          key.rightTangent = key.leftTangent;
          break;
      }
    }
  }

  /**
   * Adds a scalar key and refreshes key ordering and derived tangents.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @param {number} value Curve parameter.
   * @param {number} [interpolation = Tr2CurveInterpolation.HERMITE] Curve parameter.
   * @param {number} [leftTangent = 0] Curve parameter.
   * @param {number} [rightTangent = 0] Curve parameter.
   * @param {number} [tangentType = Tr2CurveTangentType.AUTO_CLAMP] Curve parameter.
   * @returns {void}
   */
  AddKey(time, value, interpolation = Tr2CurveInterpolation.HERMITE, leftTangent = 0, rightTangent = 0, tangentType = Tr2CurveTangentType.AUTO_CLAMP)
  {
    const key = new Tr2CurveScalarKey();
    key.time = time;
    key.value = value;
    key.leftTangent = leftTangent;
    key.rightTangent = rightTangent;
    key.interpolation = interpolation;
    key.tangentType = tangentType;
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
   * Gets the mutable key list.
   *
   * @implemented
   * @returns {Tr2CurveScalarKey[]} The curve result.
   * @carbon
   */
  GetKeys()
  {
    return this.keys;
  }

  /**
   * Applies a compact curve definition and refreshes derived key state.
   *
   * @adapted JavaScript has no memcpy over structs: copies each key field into the resized list.
   * @param {{keys: Tr2CurveScalarKey[], keyCount: number, extrapolationBefore: number, extrapolationAfter: number}} definition Authored key range and extrapolation.
   * @returns {void}
   * @carbon
   */
  SetDefinition(definition)
  {
    this.extrapolationBefore = definition.extrapolationBefore;
    this.extrapolationAfter = definition.extrapolationAfter;
    // Tr2CurveScalar.cpp:556-561: Resize, then copy the definition's keys over the records.
    this.keys.Resize(definition.keyCount);
    for (let i = 0; i < definition.keyCount; i++)
    {
      const key = this.keys[i], source = definition.keys[i];
      key.time = source.time;
      key.value = source.value;
      key.leftTangent = source.leftTangent;
      key.rightTangent = source.rightTangent;
      key.id = source.id;
      key.interpolation = source.interpolation;
      key.tangentType = source.tangentType;
    }
    this.OnKeysChanged();
  }

  /**
   * Gets a compact curve definition using the current key list.
   *
   * @adapted JavaScript has no raw pointers: the definition holds the key list itself, where Carbon holds a pointer to the first key, null when empty.
   * @returns {{keys: Tr2CurveScalarKey[], keyCount: number, extrapolationBefore: number, extrapolationAfter: number}} The curve result.
   * @carbon
   */
  GetDefinition()
  {
    return {
      keys: this.keys,
      keyCount: this.keys.length,
      extrapolationBefore: this.extrapolationBefore,
      extrapolationAfter: this.extrapolationAfter
    };
  }

  /**
   * Samples the curve into numeric storage with Carbon Float_16 rounding.
   *
   * @adapted the destination is numeric typed-array storage, where Carbon's holds Float_16: each value is rounded through a half float.
   * @param {{width: number, stride: number, data: Float32Array|number[]}} destination Raster output and stride.
   * @returns {void}
   * @carbon
   */
  Rasterize(destination)
  {
    for (let i = 0; i < destination.width; i++)
    {
      const t = destination.width === 1 ? 0.5 : Math.fround(Math.fround(i) / Math.fround(destination.width - 1));
      // Float_16 storage: the value as a half holds it.
      destination.data[i * destination.stride] = num.fromHalfFloat(num.toHalfFloat(this.GetValue(t)));
    }
  }

  /**
   * Converts caller time into curve-local scaled time.
   *
   * @param {number} time Time in seconds.
   * @returns {number} The curve result.
   */
  GetScaledTime(time)
  {
    return time / this.timeScale - this.timeOffset;
  }

  /**
   * Converts caller time into the authored key range according to extrapolation.
   *
   * @adapted JavaScript has no modf: the wrap is in getWrappedLocalTime, where a zero-length key range returns the
   *   first key time; the result stays a double, where Carbon narrows it to float.
   * @param {number} time Time in seconds.
   * @returns {number} The curve result.
   * @carbon
   */
  GetLocalTime(time)
  {
    if (!this.keys.length)
    {
      return 0;
    }
    const scaledTime = this.GetScaledTime(time);
    const first = this.keys[0].time;
    const last = this.keys[this.keys.length - 1].time;
    return Tr2CurveScalar.getWrappedLocalTime(scaledTime, first, last, this.extrapolationBefore, this.extrapolationAfter);
  }

  /**
   * One-shot static rasterization helper for compact curve definitions.
   *
   * @adapted Ours: statics are camelCase, so this forwards to rasterize, which holds Carbon's body.
   * @param {{width: number, stride: number, data: Float32Array|number[]}} destination Raster output and stride.
   * @param {{keys: Tr2CurveScalarKey[], keyCount: number, extrapolationBefore: number, extrapolationAfter: number}} definition Authored key range and extrapolation.
   * @returns {void}
   * @carbon
   */
  static Rasterize(destination, definition)
  {
    this.rasterize(destination, definition);
  }

  /**
   * One-shot static rasterization helper for compact curve definitions.
   *
   * @param {{width: number, stride: number, data: Float32Array|number[]}} destination Raster output and stride.
   * @param {{keys: Tr2CurveScalarKey[], keyCount: number, extrapolationBefore: number, extrapolationAfter: number}} definition Authored key range and extrapolation.
   * @returns {void}
   * @carbon
   */
  static rasterize(destination, definition)
  {
    const curve = new Tr2CurveScalar();
    curve.SetDefinition(definition);
    curve.Rasterize(destination);
  }

  /**
   * Class-local view of the native extrapolation chooser values.
   * @type {Object<string, number>}
   */
  static Tr2CurveExtrapolation = Tr2CurveExtrapolation;

}

// Native exposure ends at this concrete table (Tr2CurveScalar_Blue.cpp).
