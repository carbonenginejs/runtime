import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Curves/Tr2TranslationAdapter.h
// Source: trinity/trinity/Curves/Tr2TranslationAdapter.cpp
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { ITriVectorFunction } from "#blue";
import { meta, type } from "#schema";
import { CcpTime } from "#blue";


/**
 * Vector function wrapping a child vector curve behind its own time remapping
 * and rotating the sampled offset by a fixed rotation, falling back to a fixed
 * authored vector when no child curve is attached.
 */
@be.define({
  name: "Tr2TranslationAdapter",
  // Tr2TranslationAdapter.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ ITriVectorFunction ],
  interfaces: [ ITriVectorFunction ],
  members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.METHOD, "RandomizeStart", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "ScaleTime", be.WRAP ],
    [ be.METHOD, "ResetStart", be.WRAP ]
  ]
})
@meta.ui({
  icon: "tree/trivectorcurve.png"
})
export class Tr2TranslationAdapter extends ITriVectorFunction
{
  /**
   * Fallback three-component translation sampled when no child curve is attached. Spatial units
   * belong to the consuming object.
   * @type {Float32Array}
   */
  @type.vec3
  value = vec3.create();

  /**
   * Optional child vector function sampled using the adapter's local time.
   * @type {ITriVectorFunction|null}
   */
  @type.object.ref("ITriVectorFunction")
  curve = null;

  /**
   * Quaternion (x, y, z, w) applied to the sampled or fallback vector by Update; UpdateValue and
   * GetValueAt do not apply it.
   * @type {Float32Array}
   */
  @type.quat
  rotationOffset = quat.create();

  /**
   * Cached three-component vector from the latest update, returned by InterpolatedPosition.
   * @type {Float32Array}
   */
  @type.vec3
  currentValue = vec3.create();

  /**
   * m_start - Blue ticks of the first tick-overload sample; zero is unset (latched by the ...Ticks methods, cleared by ResetStart).
   * @type {number}
   * @carbon
   */
  _start = 0;

  /**
   * m_offset - Blue ticks added to the latched local time by the ...Ticks methods; set by RandomizeStart.
   * @type {number}
   * @carbon
   */
  _offset = 0;

  /**
   * Dimensionless divisor applied to incoming curve time.
   * @type {number}
   * @carbon
   */
  _timeScale = 1;

  /**
   * Reusable JavaScript scratch vector for the derivative's sample at local time.
   * @type {Float32Array}
   */
  _dotValue0 = vec3.create();

  /**
   * Reusable JavaScript scratch vector for the derivative's sample 0.1 seconds before local time.
   * @type {Float32Array}
   */
  _dotValue1 = vec3.create();

  /**
   * Updates the cached vector through the required child Update method when present.
   * Uses the native double-time path; a missing child leaves the cache unchanged.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    if (this.curve)
    {
      this.curve.Update(this.GetLocalTime(time), this.currentValue);
    }
  }

  /**
   * Updates the cache and copies the vector into the output buffer.
   * JavaScript retains the native double-time path with seconds first and output last; Update__Ticks is the Be::Time overload.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update(time, out)
  {
    if (this.curve)
    {
      this.curve.Update(this.GetLocalTime(time), this.currentValue);
    }
    else
    {
      vec3.copy(this.currentValue, this.value);
    }
    vec3.applyQuaternion(this.currentValue, this.currentValue, this.rotationOffset);
    return vec3.copy(out, this.currentValue);
  }

  /**
   * Samples the child in local time, or copies the authored fallback value.
   * JavaScript retains the native double-time path with seconds first and output last.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt(time, out)
  {
    if (this.curve)
    {
      return this.curve.GetValueAt(this.GetLocalTime(time), out);
    }
    return vec3.copy(out, this.value);
  }

  /**
   * Computes Carbon's backward finite difference without rotation offset.
   * JavaScript retains the native double-time path with seconds first and output last.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination derivative.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueDotAt(time, out)
  {
    if (!this.curve)
    {
      return vec3.zero(out);
    }
    const localTime = this.GetLocalTime(time);
    this.curve.GetValueAt(localTime, this._dotValue0);
    this.curve.GetValueAt(localTime - 0.1, this._dotValue1);
    // Fix (Tr2TranslationAdapter.cpp:102-137; Carbon known defect CE-474): Carbon returns (v(t - 0.1) - v(t)) / 0.1,
    // the velocity reversed; the port returns (v(t) - v(t - 0.1)) / 0.1.
    vec3.subtract(out, this._dotValue0, this._dotValue1);
    // Carbon divides by 0.1f, and its Vector3 operator/ multiplies by 1.0f / 0.1f, which is 10.0f exactly
    // (Vector3_inline.h:83-88).
    return vec3.scale(out, out, 10);
  }

  /**
   * Carbon's GetValueDotAt(Be::Time): latches the start, then the backward difference at local time (cpp:102-117).
   * JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination derivative.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueDotAt__Ticks(time, out)
  {
    if (this._start === 0) this._start = time;
    if (!this.curve)
    {
      return vec3.zero(out);
    }
    const localTime = this.GetLocalTime__Ticks(time);
    this.curve.GetValueAt(localTime, this._dotValue0);
    this.curve.GetValueAt(localTime - 0.1, this._dotValue1);
    // Fix (Tr2TranslationAdapter.cpp:102-137; Carbon known defect CE-474): Carbon returns (v(t - 0.1) - v(t)) / 0.1,
    // the velocity reversed; the port returns (v(t) - v(t - 0.1)) / 0.1.
    vec3.subtract(out, this._dotValue0, this._dotValue1);
    // Carbon divides by 0.1f, and its Vector3 operator/ multiplies by 1.0f / 0.1f, which is 10.0f exactly
    // (Vector3_inline.h:83-88).
    return vec3.scale(out, out, 10);
  }

  /**
   * Writes the native zero second derivative.
   * JavaScript combines native overloads as time-first/output-last calls.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time.
   * @param {Float32Array} out Destination derivative.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return vec3.zero(out);
  }

  /**
   * Copies the cached position without sampling the child.
   * JavaScript uses a caller-owned array with time first instead of the native output pointer.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time.
   * @param {Float32Array|Float64Array} out Destination position.
   * @returns {Float32Array|Float64Array} The destination.
   * @carbon
   */
  InterpolatedPosition(_time, out)
  {
    return vec3.copy(out, this.currentValue);
  }

  /**
   * Chooses a random local offset within the supplied radius.
   * Uses the native CRT rand()/modulo tick arithmetic; the offset is stored in ticks.
   *
   * @implemented
   * @param {number} [range] Radius in seconds; zero, or omitted as Blue's optional argument passes 0, selects 60.
   * @returns {void}
   */
  RandomizeStart(range)
  {
    if (!range)
    {
      range = 60;
    }
    const trange = CcpTime.timeFromDouble(Math.fround(range));
    this._offset = carbonRandom.crtRand() % ((trange * 2) | 0) - trange;
  }

  /**
   * Sets the divisor used for local curve time.
   *
   * @implemented
   * @param {number} scale Time divisor.
   * @returns {void}
   */
  ScaleTime(scale)
  {
    this._timeScale = scale;
  }

  /**
   * Clears the retained start timestamp.
   *
   * @implemented
   * @returns {void}
   */
  ResetStart()
  {
    this._start = 0;
  }

  /**
   * Computes the native private double-time local value.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} Scaled time in seconds.
   * @carbon
   */
  GetLocalTime(time)
  {
    return time / this._timeScale;
  }

  /**
   * Carbon's GetLocalTime(Be::Time): ticks since the latched start plus the offset, in scaled seconds (Tr2TranslationAdapter.cpp:186-189).
   * JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @implemented
   * @param {number} time Scene time in Blue 100ns ticks.
   * @returns {number} Local time in seconds.
   * @carbon
   */
  GetLocalTime__Ticks(time)
  {
    return CcpTime.timeAsDouble(time - this._start + this._offset) / this._timeScale;
  }

  /**
   * Carbon's Update(Be::Time): latches the start on first use, then updates from local time and applies the rotation offset.
   * JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update__Ticks(time, out)
  {
    if (this._start === 0) this._start = time;
    if (this.curve)
    {
      this.curve.Update(this.GetLocalTime__Ticks(time), this.currentValue);
    }
    else
    {
      vec3.copy(this.currentValue, this.value);
    }
    vec3.applyQuaternion(this.currentValue, this.currentValue, this.rotationOffset);
    return vec3.copy(out, this.currentValue);
  }

  /**
   * Carbon's GetValueAt(Be::Time): latches the start on first use and samples the child at local time.
   * JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt__Ticks(time, out)
  {
    if (this._start === 0) this._start = time;
    if (this.curve)
    {
      return this.curve.GetValueAt(this.GetLocalTime__Ticks(time), out);
    }
    return vec3.copy(out, this.value);
  }
}

// Exact native exposure table; ITriFunction is intentionally not mapped.
