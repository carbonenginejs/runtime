// Source: trinity/trinity/Curves/Tr2ScalarExprKeyCurve.h
// Source: trinity/trinity/Curves/Tr2ScalarExprKeyCurve.cpp
// Source: trinity/trinity/Curves/Tr2ScalarExprKeyCurve_Blue.cpp
import { exposure as be } from "#be";
import { num } from "#math/num";
import { BlueList, ITriFunction, IInitialize, ITriCurveLength } from "#blue";
import { meta, type } from "#schema";
import { Tr2CurveInterpolation } from "../enums.js";
import { Tr2ScalarExprKey } from "../key/Tr2ScalarExprKey.js";
import "../../generated/include/enums.js";


/**
 * Keyed scalar curve whose key times, values and tangents are themselves
 * expressions re-evaluated on every sample, with optional cycling and reversed
 * playback over the key range.
 */
@be.define({
  name: "Tr2ScalarExprKeyCurve",
  // Tr2ScalarExprKeyCurve.h:96-99: the C++ base list, in Carbon's order.
  inherit: [ ITriFunction, IInitialize, ITriCurveLength ],
  // Tr2ScalarExprKeyCurve_Blue.cpp:58-151, in Carbon's order.
  interfaces: [ ITriFunction, IInitialize, ITriCurveLength ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "length" ],
    [ be.ATTR, "cycle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reversed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "timeOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "timeScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.ATTR_CHOOSER, "interpolation", be.READWRITE | be.PERSIST | be.ENUM, "trinity.ScalarInterpolationChooser" ],
    [ be.ATTR, "keys", be.READ | be.PERSIST ],
    [ be.METHOD, "AddKey", be.WRAP_OPTIONAL_ARGS, 3 ],
    [ be.METHOD, "RemoveKey", be.WRAP ],
    [ be.METHOD, "GetKeyCount", be.WRAP ],
    [ be.METHOD, "GetValueAt", be.WRAP ],
    [ be.METHOD, "GetKeyValue", be.WRAP ],
    [ be.METHOD, "GetKeyTime", be.WRAP ],
    [ be.METHOD, "GetKeyLeftTangent", be.WRAP ],
    [ be.METHOD, "GetKeyRightTangent", be.WRAP ],
    [ be.METHOD, "GetKeyInterpolation", be.WRAP ],
    [ be.METHOD, "SetKeyValue", be.WRAP ],
    [ be.METHOD, "SetKeyTime", be.WRAP ],
    [ be.METHOD, "SetKeyLeftTangent", be.WRAP ],
    [ be.METHOD, "SetKeyRightTangent", be.WRAP ],
    [ be.METHOD, "SetKeyInterpolation", be.WRAP ],
    [ be.METHOD, "Sort", be.WRAP ]
  ]
})
@meta.ui({
  deprecated: true
})
export class Tr2ScalarExprKeyCurve extends ITriFunction
{
  /**
   * Authored name identifying the expression-key scalar curve.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Enables repeated sampling after remapped time passes the evaluated key range.
   * @type {boolean}
   */
  @type.boolean
  cycle = false;

  /**
   * Enables the native reverse-playback branch over the evaluated key span.
   * @type {boolean}
   */
  @type.boolean
  reversed = false;

  /**
   * Offset in seconds subtracted after dividing sample time by timeScale.
   * @type {number}
   */
  @type.float32
  timeOffset = 0;

  /**
   * Dimensionless divisor converting input seconds to curve-local time.
   * @type {number}
   */
  @type.float32
  timeScale = 1;

  /**
   * Scalar cached by UpdateValue or the JavaScript Update convenience; native float.
   * @type {number}
   */
  @type.float32
  currentValue = 0;

  /**
   * m_interpolation (uint32_t) [READWRITE, PERSIST, ENUM].
   * Default interpolation code used by AddKey and sampling without a preceding key. Native
   * choices are CONSTANT, LINEAR and HERMITE.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Curves/Tr2ScalarExprKeyCurve_Blue.cpp:71); chooser ScalarInterpolationChooser (trinity/trinity/Curves/Tr2ScalarExprKeyCurve_Blue.cpp:9).
   */
  @type.uint32
  @type.enum("trinity.ScalarInterpolationChooser")
  interpolation = Tr2CurveInterpolation.LINEAR;

  /**
   * Owned expression keys in stored evaluation order; reevaluation can change their times, values
   * and tangents.
   * @type {BlueList<Tr2ScalarExprKey>}
   */
  @type.list("Tr2ScalarExprKey")
  keys = new BlueList();

  /**
   * Live difference between the last and first stored key times, in seconds; zero for an empty
   * list. Reading this accessor does not reevaluate expressions.
   * @type {number}
   * @returns {number} The last key time minus the first, in seconds; 0 without keys.
   */
  @type.float32
  get length()
  {
    return this.Length();
  }

  /**
   * Native scalar fallback returned by GetKeyLeftTangent when the requested key is absent.
   * @type {number}
   * @carbon
   */
  startTangent = 0;

  /**
   * Native scalar fallback returned by GetKeyRightTangent when the requested key is absent.
   * @type {number}
   * @carbon
   */
  endTangent = 0;

  /**
   * Re-evaluates expressions in stored key order without sorting.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    this._ReEvaluateKeys();
    return true;
  }

  /**
   * Gets authored duration.
   *
   * @implemented
   * @returns {number} The last key time minus the first, in seconds; 0 without keys.
   * @carbon
   */
  Length()
  {
    if (!this.keys.length)
    {
      return 0;
    }
    return Number(this.keys[this.keys.length - 1].time) - Number(this.keys[0].time);
  }

  /**
   * Updates cached value.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @carbon
   */
  UpdateValue(time)
  {
    this.currentValue = this.GetValueAt(time);
  }

  /**
   * JS convenience sample returning the cached value, unlike native void UpdateValue.
   *
   * @param {number} time Time in seconds.
   * @returns {number} The new currentValue.
   */
  Update(time)
  {
    this.currentValue = this.GetValueAt(time);
    return this.currentValue;
  }

  /**
   * Gets value at a time.
   *
   * @adapted JS Number arithmetic and the existing scalar Hermite helper replace
   *   native float temporaries. Native key-value-based cycling/reversal is retained.
   * @param {number} time Time in seconds.
   * @returns {number} The curve's value at that time; 0 without keys.
   */
  GetValueAt(time)
  {
    if (!this.keys.length)
    {
      return 0;
    }
    this._ReEvaluateKeys();
    const length = this.Length();
    time = time / this.timeScale - this.timeOffset;
    if (length <= 0 || time <= 0)
    {
      return Number(this.keys[0].value);
    }
    const first = this.keys[0];
    const last = this.keys[this.keys.length - 1];
    if (time > length + Number(first.time))
    {
      if (this.cycle)
      {
        time = Number(first.value) + (time - Number(first.value)) % length;
      }
      else
      {
        return Number(this.reversed ? first.value : last.value);
      }
    }
    if (this.reversed)
    {
      time = Number(first.value) + (length - (time - Number(first.value)));
    }
    if (time <= Number(first.time))
    {
      return this._Interpolate(time, null, first);
    }
    if (time >= Number(last.time))
    {
      return this._Interpolate(time, last, null);
    }
    let startKey = first;
    let endKey = first;
    for (let i = 1; i < this.keys.length; i++)
    {
      startKey = endKey;
      endKey = this.keys[i];
      if (Number(endKey.time) > time)
      {
        break;
      }
    }
    // Native comparisons all fail for NaN; it still samples the final segment.
    return this._Interpolate(time, startKey, endKey);
  }

  /**
   * Gets a key time.
   *
   * @implemented
   * @param {number} index The key's index.
   * @returns {number} The key's time in seconds.
   */
  GetKeyTime(index)
  {
    return this.keys[index].time;
  }

  /**
   * Sets a key time.
   *
   * @adapted retains the existing JS out-of-range no-op instead of native unchecked indexing.
   * @param {number} index The key's index.
   * @param {number} time The key's time in seconds.
   */
  SetKeyTime(index, time)
  {
    if (this.keys[index])
    {
      this.keys[index].time = time;
    }
  }

  /**
   * Gets a key value.
   *
   * @implemented
   * @param {number} index The key's index.
   * @returns {number} The key's value.
   */
  GetKeyValue(index)
  {
    return this.keys[index].value;
  }

  /**
   * Sets a key value.
   *
   * @adapted retains the existing JS out-of-range no-op instead of native unchecked indexing.
   * @param {number} index The key's index.
   * @param {number} value The key's value.
   */
  SetKeyValue(index, value)
  {
    if (this.keys[index])
    {
      this.keys[index].value = value;
    }
  }

  /**
   * Gets the number of keys.
   *
   * @implemented
   * @returns {number} The number of keys.
   */
  GetKeyCount()
  {
    return this.keys.length;
  }

  /**
   * Gets a key interpolation value.
   *
   * @implemented
   * @param {number} index The key's index.
   * @returns {number} The key's Tr2CurveInterpolation value.
   */
  GetKeyInterpolation(index)
  {
    return this.keys[index].interpolation;
  }

  /**
   * Sets a key interpolation value.
   *
   * @adapted retains the existing JS out-of-range no-op instead of native unchecked indexing.
   * @param {number} index The key's index.
   * @param {number} interpolation The Tr2CurveInterpolation value.
   */
  SetKeyInterpolation(index, interpolation)
  {
    if (this.keys[index])
    {
      this.keys[index].interpolation = interpolation;
    }
  }

  /**
   * Gets a key left tangent.
   *
   * @implemented
   * @param {number} index The key's index.
   * @returns {number} The key's left tangent, or startTangent when there is no such key.
   */
  GetKeyLeftTangent(index)
  {
    const key = this.keys[index];
    return key ? key.left : this.startTangent;
  }

  /**
   * Sets a key left tangent.
   *
   * @implemented
   * @param {number} index The key's index.
   * @param {number} tangent The left tangent.
   */
  SetKeyLeftTangent(index, tangent)
  {
    if (this.keys[index])
    {
      this.keys[index].left = tangent;
    }
  }

  /**
   * Gets a key right tangent.
   *
   * @implemented
   * @param {number} index The key's index.
   * @returns {number} The key's right tangent, or endTangent when there is no such key.
   */
  GetKeyRightTangent(index)
  {
    const key = this.keys[index];
    return key ? key.right : this.endTangent;
  }

  /**
   * Sets a key right tangent.
   *
   * @implemented
   * @param {number} index The key's index.
   * @param {number} tangent The right tangent.
   */
  SetKeyRightTangent(index, tangent)
  {
    if (this.keys[index])
    {
      this.keys[index].right = tangent;
    }
  }

  /**
   * JS convenience tangent accessor.
   *
   * @param {number} index The key's index.
   * @param {boolean} [left] Whether to read the left tangent; otherwise the right.
   * @returns {number} The tangent.
   */
  GetKeyTangent(index, left = false)
  {
    return left ? this.GetKeyLeftTangent(index) : this.GetKeyRightTangent(index);
  }

  /**
   * JS convenience tangent setter.
   *
   * @param {number} index The key's index.
   * @param {number} value The tangent.
   * @param {boolean} [left] Whether to set the left tangent; otherwise the right.
   */
  SetKeyTangent(index, value, left = false)
  {
    if (left)
    {
      this.SetKeyLeftTangent(index, value);
    }
    else
    {
      this.SetKeyRightTangent(index, value);
    }
  }

  /**
   * Adds a key through the native typed list mutation surface.
   *
   * @adapted construction uses new and retains JS optional defaults and the existing
   *   insertion scan (NaN inserts first); native instance creation can fail.
   * @param {number} time The key's time in seconds.
   * @param {number} value The key's value.
   * @param {number} [leftTangent] The key's left tangent.
   * @param {number} [rightTangent] The key's right tangent.
   * @param {number} [interpolation] The key's Tr2CurveInterpolation value; the curve's interpolation by default.
   * @returns {number} The index the key was inserted at.
   */
  AddKey(time, value, leftTangent = 0, rightTangent = 0, interpolation = this.interpolation)
  {
    let index = 0;
    while (index < this.keys.length && Number(this.keys[index].time) <= time)
    {
      index++;
    }
    const key = new Tr2ScalarExprKey();
    key.time = time;
    key.value = value;
    key.left = leftTangent;
    key.right = rightTangent;
    key.interpolation = interpolation;
    this.keys.Insert(index, key);
    return index;
  }

  /**
   * Removes a key through the native typed list mutation surface.
   *
   * @adapted invalid JS indexes are ignored; a negative index must not become the
   *   BlueList clear sentinel because the native method receives an unsigned index.
   * @param {number} index The key's index; anything but a non-negative integer is ignored.
   */
  RemoveKey(index)
  {
    if (Number.isInteger(index) && index >= 0) this.keys.Remove(index);
  }

  /**
   * Re-evaluates expressions; the native editor compatibility name does not sort.
   *
   * @implemented
   */
  Sort()
  {
    this._ReEvaluateKeys();
  }

  /**
   * Re-evaluates every key's expressions in order, passing each key its
   * predecessor so expressions can reference prevKeyTime and prevKeyValue.
   *
   * @implemented
   * @carbon
   */
  _ReEvaluateKeys()
  {
    let previousKey = null;
    const keys = this.keys;
    for (let i = 0; i < keys.length; i++)
    {
      const key = keys[i];
      key.UpdateValues(previousKey);
      previousKey = key;
    }
  }

  /**
   * JS convenience conversion, separate from the native key-value-based sample gates.
   * Converts caller time into curve-local time by applying timeScale and
   * timeOffset, reversing it when `reversed` is set and wrapping it into the
   * key-range length when `cycle` is set.
   *
   * @param {number} time Time in seconds.
   * @returns {number} The curve-local time.
   */
  GetLocalTime(time)
  {
    const length = this.Length();
    let localTime = time / this.timeScale - this.timeOffset;
    if (this.reversed)
    {
      localTime = length - localTime;
    }
    if (this.cycle && length > 0)
    {
      localTime %= length;
      if (localTime < 0)
      {
        localTime += length;
      }
    }
    return localTime;
  }

  /**
   * Interpolates between two adjacent keys using the left key's mode; a null key
   * on either side means the sample lies outside the key range and that end is
   * held flat at the present key's value.
   *
   * @adapted JS Number arithmetic and a scalar return replace native float/out storage;
   *   Hermite uses the existing equivalent scalar helper.
   * @param {number} time Curve-local time in seconds.
   * @param {Tr2ScalarExprKey|null} lastKey The key before the time, or null before the first key.
   * @param {Tr2ScalarExprKey|null} nextKey The key after the time, or null after the last key.
   * @returns {number} The interpolated value.
   * @carbon
   */
  _Interpolate(time, lastKey, nextKey)
  {
    let deltaTime = this.Length();
    let startValue = Number(this.keys[0].value);
    let endValue = Number(this.keys[this.keys.length - 1].value);
    let interpolation = this.interpolation;
    if (lastKey)
    {
      interpolation = Number(lastKey.interpolation);
      time -= Number(lastKey.time);
    }
    switch (interpolation)
    {
      case Tr2CurveInterpolation.LINEAR:
        if (lastKey && nextKey)
        {
          startValue = Number(lastKey.value);
          endValue = Number(nextKey.value);
          deltaTime = Number(nextKey.time) - Number(lastKey.time);
        }
        else if (!lastKey && nextKey)
        {
          startValue = Number(nextKey.value);
          endValue = Number(nextKey.value);
          deltaTime = Number(nextKey.time);
        }
        else if (lastKey && !nextKey)
        {
          startValue = Number(lastKey.value);
          endValue = Number(lastKey.value);
          deltaTime = this.Length() - Number(lastKey.time);
        }
        return startValue + (endValue - startValue) * (time / deltaTime);
      case Tr2CurveInterpolation.HERMITE:
        {
          let inTangent = 0;
          let outTangent = 0;
          if (lastKey && nextKey)
          {
            startValue = Number(lastKey.value);
            inTangent = Number(lastKey.right);
            endValue = Number(nextKey.value);
            outTangent = Number(nextKey.left);
            deltaTime = Number(nextKey.time) - Number(lastKey.time);
          }
          else if (!lastKey && nextKey)
          {
            startValue = Number(nextKey.value);
            endValue = Number(nextKey.value);
            outTangent = Number(nextKey.left);
            deltaTime = Number(nextKey.time);
          }
          else if (lastKey && !nextKey)
          {
            startValue = Number(lastKey.value);
            endValue = Number(lastKey.value);
            inTangent = Number(lastKey.right);
            deltaTime = this.Length() - Number(lastKey.time);
          }
          return num.cubicHermite(startValue, inTangent, endValue, outTangent, time / deltaTime);
        }
      default:
        return Number(this.keys[0].value);
    }
  }
}

// Native exposure maps the three contracts without the concrete class.
