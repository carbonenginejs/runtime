// Source: trinity/trinity/Curves/Tr2CurveConstant.h
// Source: trinity/trinity/Curves/Tr2CurveConstant.cpp
import { ITriScalarFunction, ITriVectorFunction, ITriQuaternionFunction, ITriColorFunction, ITriFunction, CcpTime } from "#blue";
import { quat } from "#math/quat";
import { copyArrayLike } from "#utils";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { exposure as be } from "#be";
import { type } from "#schema";


/**
 * Curve returning the same authored vec4 at every time, usable as a scalar,
 * vector, quaternion or color function; its derivatives are always zero
 * (identity for quaternions). JavaScript combines native overloads into time-first
 * calls with an optional output buffer; the mapped interfaces retain their identities.
 */
@be.define({
  name: "Tr2CurveConstant",
  // Tr2CurveConstant.h:7-11: the C++ base list, in Carbon's order.
  inherit: [ ITriScalarFunction, ITriVectorFunction, ITriQuaternionFunction, ITriColorFunction ],
  interfaces: [ ITriScalarFunction, ITriVectorFunction, ITriQuaternionFunction, ITriColorFunction, ITriFunction ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ]
})
// Carbon adds this entry by hand, through ITriScalarFunction (Tr2CurveConstant_Blue.cpp:16-19).
export class Tr2CurveConstant extends ITriScalarFunction
{
  /**
   * Name identifying this constant function across its mapped value interfaces (native std::string m_name).
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * m_value (Vector4) [READ], exposed as "currentValue" (Tr2CurveConstant_Blue.cpp:27): the constant; scalar sampling
   * reads x.
   * @type {Float32Array|number[]}
   */
  @type.vec4
  currentValue = vec4.create();

  /**
   * Carbon's second name for m_value, "value" [READWRITE, PERSIST] (Tr2CurveConstant_Blue.cpp:33): reads and writes
   * currentValue.
   *
   * @implemented
   * @returns {Float32Array|number[]} The constant.
   */
  @type.vec4
  get value()
  {
    return this.currentValue;
  }

  /**
   * Writes currentValue under Carbon's second name, "value" (Tr2CurveConstant_Blue.cpp:33).
   *
   * @implemented
   * @param {Float32Array|number[]} value The constant.
   */
  set value(value)
  {
    this.currentValue = value;
  }

  /**
   * Carbon no-op retained for function interface compatibility.
   *
   * @implemented
   * @param {number} _time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(_time)
  {
  }

  /**
   * Returns the scalar component, or copies the constant into the supplied output.
   *
   * @adapted JavaScript cannot overload on argument type: one method serves Carbon's scalar, vector, quaternion and
   *   color forms, the scalar one when `out` is omitted. Time first and output last; the other three forms are told
   *   apart by `out`'s length, which sets how many components are copied.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} [out] Caller-owned output storage.
   * @returns {number|Float32Array|number[]} The supplied output or scalar value.
   * @carbon
   */
  Update(time, out)
  {
    if (out === undefined)
    {
      return this.currentValue[0];
    }
    void time;
    return Tr2CurveConstant._copyValue(out, this.currentValue);
  }

  /**
   * Returns the scalar component, or copies the constant into the supplied output.
   *
   * @adapted JavaScript cannot overload on argument type: one method serves Carbon's scalar, vector, quaternion and
   *   color forms, the scalar one when `out` is omitted. Time first and output last; the other three forms are told
   *   apart by `out`'s length, which sets how many components are copied.
   * @param {number} time Time in seconds.
   * @param {Float32Array|number[]} [out] Caller-owned output storage.
   * @returns {number|Float32Array|number[]} The supplied output or scalar value.
   * @carbon
   */
  GetValueAt(time, out)
  {
    if (out === undefined)
    {
      return this.currentValue[0];
    }
    void time;
    return Tr2CurveConstant._copyValue(out, this.currentValue);
  }

  /**
   * Carbon's Update(Be::Time) for every interface the constant implements: the scalar form returns the value, the
   * vector, quaternion and color forms copy it into out (cpp:49-67, 114-131). The scalar base's one-argument tick
   * method would drop out, so the constant declares its own. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted JavaScript cannot overload on argument type: one method serves Carbon's four Be::Time forms and forwards
   *   to Update, converting the ticks with TimeAsDouble where Carbon's bodies ignore the time.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array|number[]} [out] Caller-owned output storage for the non-scalar forms.
   * @returns {number|Float32Array|number[]} The supplied output or scalar value.
   * @carbon
   */
  Update__Ticks(time, out)
  {
    return this.Update(CcpTime.timeAsDouble(time), out);
  }

  /**
   * Carbon's GetValueAt(Be::Time) for every interface the constant implements, as Update__Ticks. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted JavaScript cannot overload on argument type: one method serves Carbon's four Be::Time forms and forwards
   *   to GetValueAt, converting the ticks with TimeAsDouble where Carbon's bodies ignore the time.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array|number[]} [out] Caller-owned output storage for the non-scalar forms.
   * @returns {number|Float32Array|number[]} The supplied output or scalar value.
   * @carbon
   */
  GetValueAt__Ticks(time, out)
  {
    return this.GetValueAt(CcpTime.timeAsDouble(time), out);
  }

  /**
   * Carbon no-op retained for scalar function interface compatibility.
   *
   * @implemented
   * @param {number} _scale Curve parameter.
   * @returns {void}
   * @carbon
   */
  ScaleTime(_scale)
  {
  }

  /**
   * Gets the first derivative vector or quaternion for the supplied time.
   *
   * @implemented
   * @param {number} _time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return Tr2CurveConstant._setDerivative(out);
  }

  /**
   * Gets the second derivative vector or quaternion for the supplied time.
   *
   * @implemented
   * @param {number} _time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return Tr2CurveConstant._setDerivative(out);
  }

  /**
   * Copies the constant vector value into `out`.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Time in seconds.
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned output.
   * @carbon
   */
  InterpolatedPosition(_time, out)
  {
    return vec3.copy(out, this.currentValue);
  }

  /**
   * Copies as many components of the constant into the caller-owned `out` as it
   * can hold.
   *
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @param {Float32Array|number[]} value Curve parameter.
   * @returns {Float32Array|number[]} The caller-owned output.
   */
  static _copyValue(out, value)
  {
    return copyArrayLike(out, value);
  }

  /**
   * Writes the zero derivative into `out`, using the identity quaternion for a
   * 4-component output and the zero vector otherwise.
   *
   * @param {Float32Array|number[]} out Caller-owned output storage.
   * @returns {Float32Array|number[]} The caller-owned output.
   */
  static _setDerivative(out)
  {
    if (out.length > 3)
    {
      return quat.identity(out);
    }
    return vec3.zero(out);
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
}

// Native exposure ends at this concrete table (Tr2CurveConstant_Blue.cpp).
