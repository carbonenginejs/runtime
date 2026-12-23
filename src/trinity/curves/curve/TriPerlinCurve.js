import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/TriSequencer.h
// Source: trinity/trinity/TriSequencer.cpp
// Source: trinity/trinity/TriMath.cpp
import { type, SettingCategory } from "#schema";
import { ITriScalarFunction } from "#blue/interfaces/ITriScalarFunction";
import { ITriFunction } from "#blue/interfaces/ITriFunction";
import { CcpTime } from "#blue/CcpTime";
import { perlin1DCarbon } from "#math/noise";


/**
 * Scalar curve driven by fractal Perlin noise, mapping the noise band to
 * [offset, offset + scale] and advancing at `speed` from a per-instance random
 * phase.
 */
@be.define({
  name: "TriPerlinCurve",
  // TriSequencer.h:170-171: the C++ base list, in Carbon's order.
  inherit: [ ITriScalarFunction ],
  interfaces: [ ITriFunction, ITriScalarFunction ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "alpha", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "speed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "beta", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "N", be.READWRITE | be.PERSIST ]
  ]
})
export class TriPerlinCurve extends ITriScalarFunction
{
  /**
   * Carbon g_expressionCurveFakeRandom (Tr2CurveScalarExpression.cpp:11, the
   * "expressionCurveFakeRandom" setting, default false): a deterministic
   * random for expression previews. It is held here; the GetRandomConstant of
   * Tr2CurveScalarExpression, Tr2CurveEulerRotationExpression and
   * Tr2CurveVector3Expression read it too.
   */
  @be.setting({
    name: "expressionCurveFakeRandom",
    category: SettingCategory.CONTROLLERS
  })
  static expressionCurveFakeRandom = false;

  /**
   * Reads the shared Carbon TriRand state through the compatibility API.
   *
   * @returns {number} The TriRand seed.
   */
  static get _triRandState()
  {
    return carbonRandom.triRandGetSeed();
  }

  /**
   * Seeds the shared Carbon TriRand stream through the compatibility API.
   *
   * @param {number} seed The seed.
   */
  static set _triRandState(seed)
  {
    carbonRandom.triSrand(seed);
  }

  /** Native mName (std::wstring). */
  @type.wstring
  name = "";

  /** Native mValue: the externally writable cached result. */
  @type.float32
  value = 0;

  /** Native mOffset. */
  @type.float32
  offset = 0;

  /** Native mScale. */
  @type.float32
  scale = 1;

  /** Native mAlpha. */
  @type.float32
  alpha = 1.1;

  /** Native mSpeed. */
  @type.float32
  speed = 1;

  /** Native mBeta. */
  @type.float32
  beta = 2;

  /** mN (int) [READWRITE, PERSIST], exposed as "N" (TriSequencer_Blue.cpp:173). */
  @type.int32
  N = 3;

  /**
   * Native mLastUpdated cache sentinel; Update(-1) initially retains mValue.
   *
   * @carbon
   */
  _lastUpdated = -1;

  /**
   * mStart - seconds of the first Be::Time sample; zero is unset (TriSequencer.cpp:472-473).
   *
   * @carbon
   */
  _start = 0;
  /** @carbon */
  _startOffset = TriPerlinCurve._nextStartOffset();

  /**
   * Updates the cached value for the supplied time.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @carbon
   */
  UpdateValue(time)
  {
    this.Update(time);
  }

  /**
   * Updates and returns the cached value, skipping the noise evaluation when the
   * time is unchanged since the last call. This is the native double-seconds overload; Update__Ticks is the Be::Time one.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} The cached value.
   * @carbon
   */
  Update(time)
  {
    if (this._lastUpdated !== time)
    {
      this._lastUpdated = time;
      this.value = this.GetValueAt(time);
    }
    return this.value;
  }

  /**
   * Samples the noise at a time and maps it to [offset, offset + scale]; the
   * per-instance random phase is replaced by a fixed offset when
   * expressionCurveFakeRandom is set, so editor previews are deterministic.
   *
   * @adapted JavaScript Number seconds follows the native double overload; GetValueAt__Ticks is the Be::Time overload
   *   with its first-call origin. Existing
   *   noise arithmetic retains JS precision rather than native float rounding.
   * @param {number} time Time in seconds.
   * @returns {number} The noise mapped to [offset, offset + scale].
   * @carbon
   */
  GetValueAt(time)
  {
    let position = Number(time);
    if (TriPerlinCurve.expressionCurveFakeRandom)
    {
      position = position * this.speed + 0.21;
    }
    else
    {
      position = (position + this._startOffset) * this.speed;
    }

    const noise = TriPerlinCurve.PerlinNoise1D(position, this.alpha, this.beta, this.N);
    return ((noise + 1) / 2) * this.scale + this.offset;
  }

  /**
   * Carbon's Update(Be::Time) (TriSequencer.cpp:440-452): caches on the tick time in seconds and samples the Be::Time
   * overload. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @implemented
   * @param {number} time Scene time in Blue 100ns ticks.
   * @returns {number} The cached value.
   * @carbon
   */
  Update__Ticks(time)
  {
    const seconds = CcpTime.timeAsDouble(time);
    if (this._lastUpdated !== seconds)
    {
      this._lastUpdated = seconds;
      this.value = this.GetValueAt__Ticks(time);
    }
    return this.value;
  }

  /**
   * Carbon's GetValueAt(Be::Time) (TriSequencer.cpp:469-487): latches the first sample as the origin, then samples
   * the noise at the elapsed seconds, summing in double and narrowing to float once at the end, where the double
   * overload narrows the noise before the sum. JavaScript cannot overload on argument type, so the Be::Time overload
   * has its own name.
   *
   * @implemented
   * @param {number} time Scene time in Blue 100ns ticks.
   * @returns {number} The sampled value.
   * @carbon
   */
  GetValueAt__Ticks(time)
  {
    if (this._start === 0) this._start = CcpTime.timeAsDouble(time);

    let pos = CcpTime.timeAsDouble(time) - this._start;
    if (TriPerlinCurve.expressionCurveFakeRandom)
    {
      pos = pos * this.speed + Math.fround(0.21);
    }
    else
    {
      pos += this._startOffset;
      pos *= this.speed;
    }
    const ret = ((TriPerlinCurve.PerlinNoise1D(pos, this.alpha, this.beta, this.N) + 1) / 2) * this.scale + this.offset;
    return Math.fround(ret);
  }

  /**
   * Carbon's implementation changes output amplitude despite the historical name.
   * Carbon declaration: TriPerlinCurve::ScaleTime (trinity/trinity/TriSequencer.h:212).
   *
   * @implemented
   * @param {number} scale The new output scale.
   * @carbon
   */
  ScaleTime(scale)
  {
    this.scale = scale;
  }

  /**
   * Evaluates Carbon's 1D fractal Perlin noise, returning a value in roughly
   * [-1, 1]. Custom compatibility wrapper retains the existing static API;
   * native PerlinNoise1D is a free function in TriMath.cpp.
   *
   * @param {number} position The noise coordinate.
   * @param {number} inverseAmplitude The inverse of the amplitude scale between octaves.
   * @param {number} frequency The frequency scale between octaves.
   * @param {number} octaves The number of octaves summed.
   * @returns {number} The fractal noise value.
   */
  static PerlinNoise1D(position, inverseAmplitude, frequency, octaves)
  {
    return perlin1DCarbon(position, inverseAmplitude, frequency, octaves);
  }

  /**
   * Draws the next per-instance noise phase from Carbon's shared
   * linear-congruential TriRand state, reproducing its 32-bit integer truncation
   * so offsets match that sequence. The state is shared with other TriRand callers, as in Carbon.
   *
   * @adapted Ours: constructor defaults live on fields, so the mStartOffset field default calls this, which holds Carbon's constructor line.
   * @returns {number} TriRandInt for the limit 10000000000 truncated to a 32-bit integer.
   */
  static _nextStartOffset()
  {
    return carbonRandom.triRandInt(10000000000 | 0);
  }
}

// Source: TriSequencer_Blue.cpp:110-112,178. No ancestor exposure chain.
