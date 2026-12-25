import { exposure as be } from "#be";
// Source: trinity/trinity/Curves/Tr2CurveVector3Lerp.h
// Source: trinity/trinity/Curves/Tr2CurveVector3Lerp.cpp
import { vec3 } from "#math/vec3";
import { ITriFunction, ITriVectorFunction } from "#blue";
import { meta, type } from "#schema";
import { Tr2CurveVector3LerpKeyInterpolation } from "../enums.js";


/**
 * Vector curve that eases from a fixed initial value into a child vector curve,
 * blending over the interval ending at curveStartTime with the configured start
 * interpolation.
 */
@be.define({
  name: "Tr2CurveVector3Lerp",
  // Tr2CurveVector3Lerp.h:21-22: the C++ base list, in Carbon's order.
  inherit: [ ITriVectorFunction ],
  interfaces: [ ITriFunction, ITriVectorFunction ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "initialValue", be.READWRITE ],
    [ be.ATTR_CHOOSER, "startInterpolation", be.ENUM | be.READWRITE, "trinity.Tr2CurveVector3LerpKeyInterpolation" ],
    [ be.ATTR, "curve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curveStartTime", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ]
  ]
})
@meta.ui({
  icon: "tree/trivectorcurve.png"
})
export class Tr2CurveVector3Lerp extends ITriVectorFunction
{
  /**
   * Runs the native destructor body.
   * Carbon: ~Tr2CurveVector3Lerp (trinity/trinity/Curves/Tr2CurveVector3Lerp.cpp:16-19).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.curve = null;
  }


  /**
   * Authored curve label stored as native std::string.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Starting vector for the blend into the child curve; copied to output when no child exists.
   * @type {Float32Array}
   */
  @type.vec3
  initialValue = vec3.create();

  /**
   * Native LINEAR or HERMITE mode used during the initial blend interval.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Curves/Tr2CurveVector3Lerp_Blue.cpp:39); chooser Tr2CurveVector3LerpKeyInterpolationChooser (trinity/trinity/Curves/Tr2CurveVector3Lerp_Blue.cpp:7).
   */
  @type.int32
  @type.enum("trinity.Tr2CurveVector3LerpKeyInterpolation")
  startInterpolation = Tr2CurveVector3LerpKeyInterpolation.HERMITE;

  /**
   * Child vector function sampled at time minus curveStartTime after the initial blend.
   * @type {ITriVectorFunction|null}
   */
  @type.object.ref("ITriVectorFunction")
  curve = null;

  /**
   * Seconds subtracted from child sampling time; positive values also define the initial blend duration.
   * @type {number}
   */
  @type.float32
  curveStartTime = 1;

  /**
   * Cached vector produced by the most recent update.
   * @type {Float32Array}
   */
  @type.vec3
  currentValue = vec3.create();

  /**
   * Scratch vector holding the child curve sample at time zero for initial blending.
   * @type {Float32Array}
   */
  _curveStartValue = vec3.create();

  /**
   * Updates the cached value for the supplied time.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.GetValueAt(time, this.currentValue);
  }

  /**
   * Copies the native returned vector into a caller-owned output buffer.
   *
   * @adapted JavaScript has no by-value structs: writes the caller's `out` where Carbon returns a Vector3 by value;
   *   forwards to GetValueAt, which holds the body Carbon has here.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination vector.
   * @returns {Float32Array} The destination.
   */
  GetValue(time, out)
  {
    return this.GetValueAt(time, out);
  }

  /**
   * Updates the cache and copies it into the caller-owned output.
   * JavaScript combines native time overloads with seconds first and output last.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update(time, out)
  {
    this.GetValueAt(time, this.currentValue);
    return vec3.copy(out, this.currentValue);
  }

  /**
   * Samples into the caller-owned output without updating the cache.
   * JavaScript combines native time overloads with seconds first and output last.
   *
   * @adapted Ours: time first and output last; computes in `out` what Carbon's GetValue returns by value.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt(time, out)
  {
    vec3.copy(out, this.initialValue);
    if (this.curve === null)
    {
      return out;
    }

    if (time < this.curveStartTime && this.curveStartTime > 0)
    {
      this.LerpToFirstKey(out, time);
    }
    else
    {
      this.curve.GetValueAt(time - this.curveStartTime, out);
    }
    return out;
  }

  /**
   * Retains the native no-op first derivative, leaving output unchanged.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The unchanged destination.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return out;
  }

  /**
   * Retains the native no-op second derivative, leaving output unchanged.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The unchanged destination.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return out;
  }

  /**
   * Retains the native no-op position interpolation, leaving output unchanged.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time in seconds.
   * @param {Float32Array|Float64Array} out Destination position.
   * @returns {Float32Array|Float64Array} The unchanged destination.
   * @carbon
   */
  InterpolatedPosition(_time, out)
  {
    return out;
  }

  /**
   * Blends the initial value to the child curve first value.
   * Native private helper; GetValueAt calls it only with a child curve.
   *
   * @adapted JavaScript has no by-value structs: writes the caller's `out`, and Carbon's local curveStartValue is a scratch member, where Carbon returns a Vector3 by value.
   * @param {Float32Array} out Destination vector.
   * @param {number} time Time in seconds.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  LerpToFirstKey(out, time)
  {
    // Carbon's curveStartValue is a fresh Vector3, zeroed (Vector3_inline.h:5-9), so a child that writes nothing leaves zero.
    vec3.zero(this._curveStartValue);
    this.curve.GetValueAt(0, this._curveStartValue);
    if (this.curveStartTime <= 0)
    {
      return vec3.copy(out, this._curveStartValue);
    }
    else if (this.startInterpolation === Tr2CurveVector3LerpKeyInterpolation.LINEAR)
    {
      return vec3.lerp(out, this.initialValue, this._curveStartValue, Math.fround(time) / this.curveStartTime);
    }
    const s = Math.fround(time) / this.curveStartTime;
    const c2 = -2 * s * s * s + 3 * s * s;
    const c1 = 1 - c2;
    // Hermite with 0 tangents (Tr2CurveVector3Lerp.cpp:61-70).
    vec3.scale(out, this.initialValue, c1);
    return vec3.scaleAndAdd(out, out, this._curveStartValue, c2);
  }

  /**
   * Declared and never defined.
   *
   * Carbon: Tr2CurveVector3Lerp::GetAutoTangent (trinity/trinity/Curves/Tr2CurveVector3Lerp.h:46). The header
   * declares this private const method; no translation unit in the Carbon checkout defines or calls it and no
   * exposure row names it.
   *
   * @notUsed
   * @throws {Error} Always.
   * @carbon
   */
  @meta.notUsed
  _GetAutoTangent()
  {
    throw new Error("Tr2CurveVector3Lerp.GetAutoTangent is declared in Carbon (Tr2CurveVector3Lerp.h:46) and never defined.");
  }

  /**
   * Class-local view of the native initial-blend interpolation chooser.
   * @type {Object<string, number>}
   */
  static Tr2CurveVector3LerpKeyInterpolation = Tr2CurveVector3LerpKeyInterpolation;

}

// Exact native exposure table; no inherited or implicit entries.
