// Source: trinity/trinity/Eve/Renderable/Stretch/EveRemotePositionCurve.h
// Source: trinity/trinity/Eve/Renderable/Stretch/EveRemotePositionCurve.cpp
import { exposure as be } from "#be";
import { num } from "#math/num";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { ITriVectorFunction, CcpTime } from "#blue";


/**
 * A vector function that offsets a start-point curve by a vector sweeping from
 * one authored direction to another over a fixed time, once or repeatedly.
 */
@be.define({
  name: "EveRemotePositionCurve",
  // EveRemotePositionCurve.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ ITriVectorFunction ],
  // EveRemotePositionCurve_Blue.cpp:10-19, in Carbon's order.
  interfaces: [ ITriVectorFunction ],
  members: [
    [ be.ATTR, "value", be.READWRITE ],
    [ be.ATTR, "startPositionCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "offsetDir1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "offsetDir2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "delayTime", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sweepTime", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cycle", be.READWRITE | be.PERSIST ]
  ]
})
export class EveRemotePositionCurve extends ITriVectorFunction
{
  /** m_delayTime (float) [READWRITE, PERSIST] */
  @type.float32
  delayTime = 0;

  /** m_cycle (bool) [READWRITE, PERSIST] */
  @type.boolean
  cycle = false;

  /** m_value (Vector3) [READWRITE] */
  @type.vec3
  value = vec3.create();

  /** m_offsetDir2 (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  offsetDir2 = vec3.create();

  /** m_startPositionCurve (ITriVectorFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriVectorFunction")
  startPositionCurve = null;

  /** m_offsetDir1 (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  offsetDir1 = vec3.create();

  /** m_sweepTime (float) [READWRITE, PERSIST] */
  @type.float32
  sweepTime = 1;

  /** @carbon */
  _startTime = 0;

  /** Scratch for Carbon's local startPos (EveRemotePositionCurve.cpp:64). */
  _startPosition = vec3.create();

  /** Scratch for Carbon's local currentOffsetDir (EveRemotePositionCurve.cpp:61). */
  _currentOffsetDir = vec3.create();

  /**
   * Carbon's inline UpdateValue (EveRemotePositionCurve.h:20-24) calls the double Update, which is a no-op; the sweep
   * advances only through Update__Ticks.
   *
   * @implemented
   * @param {number} time Seconds.
   * @carbon
   */
  UpdateValue(time)
  {
    this.Update(time, this._startPosition);
  }

  /**
   * Carbon's Update(double) is a no-op returning its input (EveRemotePositionCurve.cpp:75-78); Update__Ticks advances
   * the sweep.
   *
   * @implemented
   * @param {number} _time Unused seconds.
   * @param {Float32Array} out Caller-owned vec3, returned unchanged.
   * @returns {Float32Array} out
   * @carbon
   */
  Update(_time, out)
  {
    return out;
  }

  /**
   * Carbon's Update(Be::Time) (cpp:28-69): advances the sweep and writes the start-curve position plus the
   * interpolated offset into both value and out. The start time latches on the first call, the sweep stays at its
   * first direction until delayTime has passed, and with cycle set it wraps every sweepTime instead of holding at the
   * second direction. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted JavaScript cannot overload on argument type: the Be::Time overload has its own name, with out last.
   *   Retained _currentOffsetDir and _startPosition vectors replace Carbon's stack locals, and s is computed in
   *   doubles.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned vec3; zeroed when there is no start-position curve.
   * @returns {Float32Array} out
   * @carbon
   */
  Update__Ticks(time, out)
  {
    if (!this.startPositionCurve)
    {
      return vec3.zero(out);
    }
    if (this._startTime === 0)
    {
      this._startTime = time;
    }
    const timeSinceStart = Math.fround(CcpTime.timeAsDouble(time - this._startTime));
    let s = 0;
    if (timeSinceStart > this.delayTime)
    {
      if (this.cycle)
      {
        s = num.clamp((timeSinceStart - this.delayTime) % this.sweepTime / this.sweepTime, 0, 1);
      }
      else
      {
        s = num.clamp((timeSinceStart - this.delayTime) / this.sweepTime, 0, 1);
      }
    }
    vec3.lerp(this._currentOffsetDir, this.offsetDir1, this.offsetDir2, s);
    this.startPositionCurve.GetValueAt__Ticks(time, this._startPosition);
    vec3.add(this.value, this._startPosition, this._currentOffsetDir);
    return vec3.copy(out, this.value);
  }

  /**
   * Reports the value computed by the last Update; the time argument is ignored
   * and nothing is re-evaluated.
   *
   * @implemented
   * @carbon
   * @param {number} _time The time; unused.
   * @param {vec3} out Receives the last computed value.
   * @returns {vec3} `out`.
   */
  GetValueAt(_time, out)
  {
    return vec3.copy(out, this.value);
  }

  /**
   * The first derivative is not modelled for this curve; out is returned
   * untouched.
   *
   * @adapted JavaScript cannot overload: one method serves both time overloads, whose bodies are the same; out is last.
   * @carbon
   * @param {number} _time The time; unused.
   * @param {vec3} out Left untouched.
   * @returns {vec3} `out`.
   */
  GetValueDotAt(_time, out)
  {
    return out;
  }

  /**
   * The second derivative is not modelled for this curve; out is returned
   * untouched.
   *
   * @adapted JavaScript cannot overload: one method serves both time overloads, whose bodies are the same; out is last.
   * @carbon
   * @param {number} _time The time; unused.
   * @param {vec3} out Left untouched.
   * @returns {vec3} `out`.
   */
  GetValueDoubleDotAt(_time, out)
  {
    return out;
  }

  /**
   * Copies the value computed by the last Update; the time argument is ignored
   * and nothing is re-evaluated.
   *
   * @implemented
   * @carbon
   * @param {number} _time The time; unused.
   * @param {vec3} out Receives the last computed value.
   * @returns {vec3} `out`.
   */
  InterpolatedPosition(_time, out)
  {
    return vec3.copy(out, this.value);
  }
}
