// Source: trinity/trinity/Curves/Tr2CurveCombiner.h
// Source: trinity/trinity/Curves/Tr2CurveCombiner.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { ITriFunction, ITriVectorFunction, ITriCurveLength, BlueList, blue, BlueClasses } from "#blue";
import { type } from "#schema";


/**
 * Vector function returning the component-wise sum of every child vector
 * function sampled at the same time; its length is the longest child's length.
 */
@be.define({
  name: "Tr2CurveCombiner",
  // Tr2CurveCombiner.h:13-15: the C++ base list, in Carbon's order.
  inherit: [ ITriCurveLength, ITriVectorFunction ],
  // Tr2CurveCombiner_Blue.cpp:10-34, in Carbon's order.
  interfaces: [ ITriFunction, ITriVectorFunction, ITriCurveLength ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curves", be.READ | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ]
  ]
})
export class Tr2CurveCombiner extends ITriCurveLength
{
  /**
   * Name identifying this vector-function combiner (native std::string m_name).
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Typed child-vector list whose sampled values are summed (native PITriVectorFunctionVector m_curves).
   * @type {BlueList<ITriVectorFunction>}
   */
  @type.list("ITriVectorFunction")
  curves = new BlueList();

  /**
   * Three-component sum committed after all child updates succeed (native Vector3 m_currentValue).
   * @type {Float32Array}
   */
  @type.vec3
  currentValue = vec3.create();

  /**
   * Reusable JavaScript child-sample buffer for GetValueAt; UpdateValue uses invocation-local pool leases.
   * @type {Float32Array}
   */
  _childValue = vec3.create();

  /**
   * Updates every child with zeroed pooled scratch and commits the sum after success.
   * Invocation-local leases preserve nested updates and are released on failure.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    const sum = vec3.alloc();
    try
    {
      vec3.zero(sum);
      const childValue = vec3.alloc();
      try
      {
        for (const curve of this.curves)
        {
          vec3.zero(childValue);
          curve.Update(time, childValue);
          vec3.add(sum, sum, childValue);
        }
        vec3.copy(this.currentValue, sum);
      }
      finally
      {
        vec3.unalloc(childValue);
      }
    }
    finally
    {
      vec3.unalloc(sum);
    }
  }

  /**
   * Carbon's Update(Be::Time): every child updates through its own Be::Time overload, and the sum is cached
   * (Tr2CurveCombiner.cpp:45-58). JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name. Pooled vectors stand for Carbon's
   *   two stack locals.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update__Ticks(time, out)
  {
    const sum = vec3.alloc();
    try
    {
      vec3.zero(sum);
      const childValue = vec3.alloc();
      try
      {
        for (const curve of this.curves)
        {
          vec3.zero(childValue);
          curve.Update__Ticks(time, childValue);
          vec3.add(sum, sum, childValue);
        }
        vec3.copy(this.currentValue, sum);
      }
      finally
      {
        vec3.unalloc(childValue);
      }
    }
    finally
    {
      vec3.unalloc(sum);
    }
    return vec3.copy(out, this.currentValue);
  }

  /**
   * Returns the longest child exposing the exact native curve-length interface.
   * JavaScript mapped constructor identities implement native BlueCastPtr; an exposed Length method is required.
   *
   * @implemented
   * @returns {number} Duration in seconds.
   * @carbon
   */
  Length()
  {
    let maxLength = 0;
    for (const curve of this.curves)
    {
      if (blue.classes.QueryThisInterface(curve, ITriCurveLength, curve.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null)
      {
        maxLength = Math.max(curve.Length(), maxLength);
      }
    }
    return maxLength;
  }

  /**
   * Samples into a caller-owned destination instead of returning a native value.
   *
   * @adapted JavaScript has no by-value structs: writes the caller's `out` where Carbon returns a Vector3 by value.
   *   Forwards to GetValueAt, which holds Carbon's GetValue body.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   */
  GetValue(time, out)
  {
    return this.GetValueAt(time, out);
  }

  /**
   * Updates the summed cache and copies it to the destination.
   * JavaScript uses seconds-first/output-last calls instead of native overloads.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. Runs the sum
   *   through UpdateValue, whose loop Carbon repeats inline.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update(time, out)
  {
    this.UpdateValue(time);
    return vec3.copy(out, this.currentValue);
  }

  /**
   * Samples the existing child-sum algorithm into the output.
   * JavaScript uses seconds-first/output-last calls; native tick overloads are not dispatched.
   *
   * @adapted Ours: time first and output last; sums in `out` what Carbon's GetValue returns by value. Each child
   *   samples into the `_childValue` member, which is not zeroed per child as Carbon's local is, so a child that
   *   leaves its output untouched adds the value before it.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt(time, out)
  {
    vec3.zero(out);
    for (const curve of this.curves)
    {
      curve.GetValueAt(time, this._childValue);
      vec3.add(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Retains the native no-op first derivative.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The unchanged destination.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return out;
  }

  /**
   * Retains the native no-op second derivative.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The unchanged destination.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return out;
  }

  /**
   * Retains the native no-op interpolated position.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time.
   * @param {Float32Array|Float64Array} out Destination position.
   * @returns {Float32Array|Float64Array} The unchanged destination.
   * @carbon
   */
  InterpolatedPosition(_time, out)
  {
    return out;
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

// Exact native exposure table, with no inherited exposure chain.
