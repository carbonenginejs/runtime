// Source: trinity/trinity/TriSequencer.h
// Source: trinity/trinity/TriSequencer.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { ITriFunction, ITriVectorFunction, BlueList } from "#blue";
import { meta, type } from "#schema";
import { TRIOPERATOR } from "#consts/graphics";
import "#consts/graphics/trinityEnums";


/**
 * Vector function combining its child vector functions with Carbon's multiply,
 * add or average operator; multiply starts from ones and the additive paths from
 * zero. Each combiner and derivative zeroes the instance child scratch once per
 * call, as Carbon's local temporary starts at zero.
 */
@be.define({
  name: "TriVectorSequencer",
  // TriSequencer.h:23-24: the C++ base list, in Carbon's order.
  inherit: [ ITriVectorFunction ],
  // TriSequencer_Blue.cpp:13-50, in Carbon's order.
  interfaces: [ ITriFunction, ITriVectorFunction ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "start", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "operator", be.READWRITE | be.PERSIST | be.ENUM, "blue.TRIOPERATOR" ],
    [ be.ATTR, "functions", be.READ | be.PERSIST ]
  ]
})
@meta.ui({
  deprecated: true
})
export class TriVectorSequencer extends ITriVectorFunction
{
  /**
   * Authored name identifying the vector sequencer; native wide string.
   * @type {string}
   */
  @type.wstring
  name = "";

  /**
   * Retained native start timestamp in Be::Time tick units (int64 metadata); current sampling
   * does not apply it.
   * @type {number}
   */
  @type.int64
  start = 0;

  /**
   * Cached combined three-component vector, updated by Update and UpdateValue. Component units
   * depend on the child functions and selected operator.
   * @type {Float32Array}
   */
  @type.vec3
  value = vec3.create();

  /**
   * TRIOPERATOR code selecting component-wise multiplication, addition or averaging; unrecognized
   * values also take the average branch.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/TriSequencer_Blue.cpp:42); chooser TriOperator (trinity/trinity/TriConstants.cpp:185).
   */
  @type.int32
  @type.enum("blue.TRIOPERATOR")
  operator = TRIOPERATOR.TRIOP_MULTIPLY;

  /**
   * Ordered child vector functions sampled and combined at the supplied time.
   * @type {BlueList<ITriVectorFunction>}
   */
  @type.list("ITriVectorFunction")
  functions = new BlueList();

  /**
   * Reusable JavaScript scratch vector for a child value or derivative during accumulation.
   * @type {Float32Array}
   */
  _childValue = vec3.create();

  /**
   * Updates the cached result of the child vector functions.
   * Samples into invocation-local output before committing the cache through Update.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    const out = vec3.alloc();
    try
    {
      this.Update(time, out);
    }
    finally
    {
      vec3.unalloc(out);
    }
  }

  /**
   * Updates the cached result and copies it into `out`.
   * JavaScript retains seconds-first/output-last calls and existing sampling math.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update(time, out)
  {
    this.GetValueAt(time, out);
    vec3.copy(this.value, out);
    return out;
  }

  /**
   * Combines child vectors using Carbon's dispatch (TriSequencer.cpp:120-130):
   * MULTIPLY and ADD select their combiner, and EVERY other operator falls
   * to the average arm - the donor's `else`, not an ADD default.
   * JavaScript retains seconds-first/output-last calls.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt(time, out)
  {
    if (this.operator === TRIOPERATOR.TRIOP_MULTIPLY) return this.GetValueAtMult(time, out);
    if (this.operator === TRIOPERATOR.TRIOP_ADD) return this.GetValueAtAdd(time, out);
    return this.GetValueAtAverage(time, out);
  }

  /**
   * Carbon's Update(Be::Time) (TriSequencer.cpp:45-52): samples the tick overload and caches it. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update__Ticks(time, out)
  {
    this.GetValueAt__Ticks(time, out);
    vec3.copy(this.value, out);
    return out;
  }

  /**
   * Carbon's GetValueAt(Be::Time) (cpp:63-73): the same dispatch, sampling children through their Be::Time
   * overloads. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt__Ticks(time, out)
  {
    if (this.operator === TRIOPERATOR.TRIOP_MULTIPLY) return this.GetValueAtMult__Ticks(time, out);
    if (this.operator === TRIOPERATOR.TRIOP_ADD) return this.GetValueAtAdd__Ticks(time, out);
    return this.GetValueAtAverage__Ticks(time, out);
  }

  /**
   * Carbon GetValueAtMult(Vector3*, double) (cpp:132-146): seed (1,1,1), multiply
   * component-wise - the donor writes the three axes out by hand.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAtMult(time, out)
  {
    vec3.set(out, 1, 1, 1);
    vec3.zero(this._childValue);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt(time, this._childValue);
      vec3.multiply(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Carbon GetValueAtAdd(Vector3*, double) (cpp:148-160): seed zero, accumulate.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAtAdd(time, out)
  {
    vec3.zero(out);
    vec3.zero(this._childValue);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt(time, this._childValue);
      vec3.add(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Carbon GetValueAtAverage(Vector3*, double) (cpp:162-175): the multiplier is
   * computed BEFORE the size check and applied per sample. On an empty list
   * the infinite multiplier is never used and the zero seed comes back -
   * transcribed, not guarded.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAtAverage(time, out)
  {
    vec3.zero(out);
    vec3.zero(this._childValue);
    const multiplier = Math.fround(1 / this.functions.length), childValue = this._childValue;
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt(time, childValue);
      out[0] += Math.fround(childValue[0] * multiplier);
      out[1] += Math.fround(childValue[1] * multiplier);
      out[2] += Math.fround(childValue[2] * multiplier);
    }
    return out;
  }

  /**
   * Carbon GetValueAtMult(Vector3*, Be::Time) (cpp:75-89): seed (1,1,1), multiply the children's Be::Time samples
   * component-wise.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAtMult__Ticks(time, out)
  {
    vec3.set(out, 1, 1, 1);
    vec3.zero(this._childValue);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt__Ticks(time, this._childValue);
      vec3.multiply(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Carbon GetValueAtAdd(Vector3*, Be::Time) (cpp:106-118): seed zero, accumulate the children's Be::Time samples.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAtAdd__Ticks(time, out)
  {
    vec3.zero(out);
    vec3.zero(this._childValue);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt__Ticks(time, this._childValue);
      vec3.add(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Carbon GetValueAtAverage(Vector3*, Be::Time) (cpp:91-104): the children's Be::Time samples, each scaled by
   * one over the count; on an empty list the infinite multiplier is never used and the zero seed comes back.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAtAverage__Ticks(time, out)
  {
    vec3.zero(out);
    vec3.zero(this._childValue);
    const multiplier = Math.fround(1 / this.functions.length), childValue = this._childValue;
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt__Ticks(time, childValue);
      out[0] += Math.fround(childValue[0] * multiplier);
      out[1] += Math.fround(childValue[1] * multiplier);
      out[2] += Math.fround(childValue[2] * multiplier);
    }
    return out;
  }

  /**
   * Sums child-function velocities as Carbon does for every operator.
   * JavaScript retains seconds-first/output-last calls and existing sampling math.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueDotAt(time, out)
  {
    vec3.zero(out);
    vec3.zero(this._childValue);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueDotAt(time, this._childValue);
      vec3.add(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Sums child-function accelerations as Carbon does for every operator.
   * JavaScript retains seconds-first/output-last calls and existing sampling math.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueDoubleDotAt(time, out)
  {
    vec3.zero(out);
    vec3.zero(this._childValue);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueDoubleDotAt(time, this._childValue);
      vec3.add(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Carbon's GetValueDotAt(Be::Time) (cpp:178-191): sums the children's Be::Time velocities. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueDotAt__Ticks(time, out)
  {
    vec3.zero(out);
    vec3.zero(this._childValue);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueDotAt__Ticks(time, this._childValue);
      vec3.add(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Carbon's GetValueDoubleDotAt(Be::Time) (cpp:211-224): sums the children's Be::Time accelerations. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueDoubleDotAt__Ticks(time, out)
  {
    vec3.zero(out);
    vec3.zero(this._childValue);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueDoubleDotAt__Ticks(time, this._childValue);
      vec3.add(out, out, this._childValue);
    }
    return out;
  }

  /**
   * Carbon leaves interpolated-position output unchanged for this sequencer.
   * JavaScript retains seconds-first/output-last calls and existing sampling math.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  InterpolatedPosition(_time, out)
  {
    return out;
  }

  /**
   * Shared operator constants exposed as a class-level convenience.
   * @type {Object<string, number>}
   */
  static TRIOPERATOR = TRIOPERATOR;

}

// Native query table deliberately omits the concrete class.
