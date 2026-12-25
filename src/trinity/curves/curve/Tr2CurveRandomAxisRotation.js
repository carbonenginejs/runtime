import { exposure as be } from "#be";
import { blue } from "#blue";
// Source: trinity/trinity/Curves/Tr2CurveRandomAxisRotation.h
// Source: trinity/trinity/Curves/Tr2CurveRandomAxisRotation.cpp
// Source: trinity/trinity/Curves/Tr2CurveRandomAxisRotation_Blue.cpp
import { random } from "#math/random";
import { fromYawPitchRollCarbon, quat } from "#math/quat";
import { ITriQuaternionFunction, ITriFunction, IInitialize } from "#blue";
import { meta, type } from "#schema";
import { CcpTime } from "#blue";


/**
 * Quaternion curve that spins at a fixed rate of one revolution per `period`
 * seconds about an axis fixed by two seed-derived random rotations applied
 * before and after the spin.
 */
@be.define({
  name: "Tr2CurveRandomAxisRotation",
  // Tr2CurveRandomAxisRotation.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ ITriQuaternionFunction, IInitialize ],
  // Tr2CurveRandomAxisRotation_Blue.cpp:10-45, in Carbon's order.
  interfaces: [ ITriFunction, ITriQuaternionFunction ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "period", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "seed", be.PERSISTONLY, "_seed" ],
    [ be.PROP, "seed" ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ]
  ]
})
@meta.ui({
  icon: "tree/trirotationcurve.png"
})
export class Tr2CurveRandomAxisRotation extends ITriQuaternionFunction
{
  /** Authored narrow-string name. */
  @type.string
  name = "";

  /** Full rotation period in seconds; zero disables the middle spin. */
  @type.float32
  period = 1;

  /** Native PERSISTONLY seed storage; readers bypass the live setter.
   * Carbon: Tr2CurveRandomAxisRotation::m_seed (trinity/trinity/Curves/Tr2CurveRandomAxisRotation.h:42); MAP_ATTRIBUTE (trinity/trinity/Curves/Tr2CurveRandomAxisRotation_Blue.cpp:27).
   */
  @type.uint32
  _seed = 0;

  /**
   * Live Blue seed property, separate from persisted backing storage.
   *
   * @implemented
   * @returns {number} The seed.
   */
  @type.uint32
  get seed()
  {
    return this.GetSeed();
  }

  /**
   * @implemented
   * @param {number} value New seed; every assignment rebuilds rotations.
   */
  set seed(value)
  {
    this.SetSeed(value);
  }

  /** Cached quaternion; exposed read-only without persistence. */
  @type.quat
  currentValue = quat.create();

  /**
   * Source runtime state; not exposed by Carbon's Blue schema.
   *
   * @carbon
   */
  preRotation = quat.create();

  /**
   * Source runtime state; not exposed by Carbon's Blue schema.
   *
   * @carbon
   */
  postRotation = quat.create();

  /** Private scratch output for the middle pitch rotation. */
  _rotation = quat.create();

  /**
   * Seeds rotations and computes the initial cached value, as the native constructor does.
   * Adapted: existing JS random generation remains in SeedChanged.
   */
  constructor()
  {
    super();
    this.SeedChanged();
    this.GetValue(0, this.currentValue);
  }

  /**
   * Advances the cached quaternion using the existing seconds-based curve contract.
   *
   * @implemented
   * @param {number} time Source time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.GetValueAt(time, this.currentValue);
  }

  /**
   * Updates the cached value and copies it into caller-owned storage.
   *
   * @adapted JavaScript retains time-first seconds and an output buffer instead
   *   of Carbon's output-first Be::Time/double overloads.
   * @param {number} time Source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The same output buffer.
   * @carbon
   */
  Update(time, out)
  {
    this.UpdateValue(time);
    return quat.copy(out, this.currentValue);
  }

  /**
   * Samples into caller-owned storage without changing the cached value.
   *
   * @adapted JavaScript retains time-first seconds and an output buffer instead
   *   of Carbon's output-first Be::Time/double overloads.
   * @param {number} time Source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The same output buffer.
   * @carbon
   */
  GetValueAt(time, out)
  {
    return this.Evaluate(out, time);
  }

  /**
   * Carbon's Update(Be::Time): the tick time wraps by the period in integer ticks before converting
   * (Tr2CurveRandomAxisRotation.cpp:31-37). JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   * Latent (Tr2CurveRandomAxisRotation.cpp:33-34; Carbon known defect CE-428) a period under one tick, zero included,
   * converts to a zero int64 and Carbon's `time % period` divides by zero, which faults; JavaScript cannot fault there,
   * so the modulo gives NaN and the sample goes on.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name. The period wrap is in GetWrappedTime
   *   and the sample in Evaluate, where Carbon wraps inline and calls GetValue; a period of zero ticks wraps to NaN
   *   where Carbon's integer modulo divides by zero.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The same output buffer.
   * @carbon
   */
  Update__Ticks(time, out)
  {
    this.Evaluate(this.currentValue, this.GetWrappedTime(time));
    return quat.copy(out, this.currentValue);
  }

  /**
   * Carbon's GetValueAt(Be::Time): samples at the tick time wrapped by the period (cpp:47-52). JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   * Latent (Tr2CurveRandomAxisRotation.cpp:50-51; Carbon known defect CE-428) a period under one tick, zero included,
   * converts to a zero int64 and Carbon's `time % period` divides by zero, which faults; JavaScript cannot fault there,
   * so the modulo gives NaN and the sample goes on.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name. The period wrap is in GetWrappedTime
   *   and the sample in Evaluate, where Carbon wraps inline and calls GetValue; a period of zero ticks wraps to NaN
   *   where Carbon's integer modulo divides by zero.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The same output buffer.
   * @carbon
   */
  GetValueAt__Ticks(time, out)
  {
    return this.Evaluate(out, this.GetWrappedTime(time));
  }

  /**
   * `TimeAsDouble(time % TimeFromDouble(abs(m_period)))`, the expression both Be::Time overloads share.
   * A zero period divides by zero in Carbon; here it yields NaN.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @returns {number} Wrapped seconds.
   */
  GetWrappedTime(time)
  {
    return CcpTime.timeAsDouble(time % CcpTime.timeFromDouble(Math.abs(this.period)));
  }

  /**
   * Leaves the caller's derivative output unchanged, as Carbon does.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The unchanged output buffer.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return out;
  }

  /**
   * Leaves the caller's second-derivative output unchanged, as Carbon does.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The unchanged output buffer.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return out;
  }

  /**
   * Samples the quaternion at the supplied time.
   *
   * @adapted writes caller-owned storage instead of returning a native value copy.
   * @param {number} time Source time in seconds.
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @returns {Float32Array|number[]} The same output buffer.
   */
  GetValue(time, out)
  {
    return this.GetValueAt(time, out);
  }

  /**
   * Evaluates the existing rotation composition.
   * Custom: extracted output-buffer helper for native GetValue. Carbon's
   * row-vector post * pitch * pre composes as gl pre * pitch * post. The
   * existing JS angle arithmetic is retained; this pass does not claim native
   * float-intermediate parity.
   *
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @param {number} time Source time in seconds.
   * @returns {Float32Array|number[]} The same output buffer.
   */
  Evaluate(out, time)
  {
    quat.copy(out, this.postRotation);
    if (this.period !== 0)
    {
      const angle = time / Math.abs(this.period) * Math.PI * 2;
      fromYawPitchRollCarbon(this._rotation, 0, angle, 0);
      quat.multiply(out, this._rotation, out);
    }
    return quat.multiply(out, this.preRotation, out);
  }

  /**
   * Rebuilds rotations only for a nonzero persisted seed.
   * The native Blue table omits IInitialize despite the C++ base; readers and
   * Copier therefore do not discover this method through that query.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    if (this.seed !== 0)
    {
      this.SeedChanged();
    }
    return true;
  }

  /**
   * Gets the stored seed.
   *
   * @implemented
   * @returns {number} Unsigned 32-bit seed.
   * @carbon
   */
  GetSeed()
  {
    return this._seed;
  }

  /**
   * Stores the seed and rebuilds rotations on every call, including equal seeds.
   *
   * @adapted >>> 0 supplies the native uint32_t argument conversion. No model
   *   event, values settle loop or changed-value return is part of this setter.
   * @param {number} seed Unsigned 32-bit seed.
   * @returns {void}
   * @carbon
   */
  SetSeed(seed)
  {
    this._seed = seed >>> 0;
    this.SeedChanged();
  }

  /**
   * Rebuilds the pre/post rotations using the existing generator.
   *
   * @adapted nonzero seeds use the current MSVC-compatible engine helper;
   *   seed zero uses the Blue actual-time clock, as Carbon does.
   *   Angle samples retain native float intermediates.
   * @returns {void}
   * @carbon
   */
  SeedChanged()
  {
    const engine = Tr2CurveRandomAxisRotation._makeMsvcDefaultRandomEngine(this.seed !== 0 ? this.seed : blue.os.GetActualTime());
    Tr2CurveRandomAxisRotation._buildCarbonRandomRotation(this.preRotation, engine);
    Tr2CurveRandomAxisRotation._buildCarbonRandomRotation(this.postRotation, engine);
  }

  /**
   * Writes one random rotation using the existing roll/pitch/yaw draw order.
   * Custom: extracted JS output-buffer helper for native SeedChanged.
   *
   * @param {Float32Array|number[]} out Caller-owned quaternion.
   * @param {Function} engine Existing unit-interval generator.
   * @returns {Float32Array|number[]} The same output buffer.
   */
  static _buildCarbonRandomRotation(out, engine)
  {
    const roll = Tr2CurveRandomAxisRotation._randomAngle(engine);
    const pitch = Tr2CurveRandomAxisRotation._randomAngle(engine);
    const yaw = Tr2CurveRandomAxisRotation._randomAngle(engine);
    return fromYawPitchRollCarbon(out, yaw, pitch, roll);
  }

  /**
   * Draws an angle with native float intermediates.
   *
   * @adapted represents the native anonymous RandAngle helper in JavaScript.
   * @param {Function} engine Existing unit-interval generator.
   * @returns {number} Angle in radians.
   */
  static _randomAngle(engine)
  {
    return Math.fround(Math.fround(engine() * Math.fround(Math.PI)) * 2);
  }

  /**
   * Builds the existing Mersenne Twister seed adapter.
   * Custom: replaces the selected C++ standard-library engine representation.
   *
   * @param {number} seed Unsigned 32-bit seed.
   * @returns {Function} Existing unit-interval generator.
   */
  static _makeMsvcDefaultRandomEngine(seed)
  {
    const engine = random.mt19937(seed >>> 0);
    return () => Math.fround(Math.fround(engine()) / Math.fround(0xffffffff));
  }
}

// Native exposure ends at this concrete table; no inherited query-chain fallback.
