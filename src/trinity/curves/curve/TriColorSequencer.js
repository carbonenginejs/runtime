// Source: trinity/trinity/TriSequencer.h
// Source: trinity/trinity/TriSequencer.cpp
import { exposure as be } from "#be";
import { vec4 } from "#math/vec4";
import { ITriFunction, ITriColorFunction, BlueList, ITriCurveLength, blue, BlueClasses } from "#blue";
import { ITriDuration } from "../ITriDuration.js";
import { meta, type } from "#schema";
import { TRIOPERATOR } from "#consts/graphics";
import "#consts/graphics/trinityEnums";


/**
 * Color function combining its child color functions with Carbon's multiply or
 * add operator; both paths start from opaque white, so an additive sequencer is
 * offset by white. Each combiner zeroes the instance child scratch once per call,
 * as Carbon's local temporary starts at zero.
 */
@be.define({
  name: "TriColorSequencer",
  // TriSequencer.h:108-110: the C++ base list, in Carbon's order.
  inherit: [ ITriColorFunction, ITriCurveLength ],
  // TriSequencer_Blue.cpp:61-99, in Carbon's order.
  interfaces: [ ITriFunction, ITriColorFunction, ITriCurveLength ],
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
export class TriColorSequencer extends ITriColorFunction
{
  /**
   * Authored name identifying the color sequencer; native wide string.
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
   * Cached combined RGBA color, updated by Update and UpdateValue. Components are not clamped
   * here.
   * @type {Float32Array}
   */
  @type.color
  value = vec4.create();

  /**
   * TRIOPERATOR code selecting component-wise multiplication; all other values use addition in
   * the current sampler.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/TriSequencer_Blue.cpp:91); chooser TriOperator (trinity/trinity/TriConstants.cpp:185).
   */
  @type.int32
  @type.enum("blue.TRIOPERATOR")
  operator = TRIOPERATOR.TRIOP_MULTIPLY;

  /**
   * Ordered child color functions sampled and combined at the supplied time.
   * @type {BlueList<ITriColorFunction>}
   */
  @type.list("ITriColorFunction")
  functions = new BlueList();

  /**
   * Reusable JavaScript RGBA scratch buffer holding each child's sampled color during
   * combination.
   * @type {Float32Array}
   */
  _childValue = vec4.create();

  /**
   * Updates the cached result of the child color functions.
   * Samples into invocation-local output before committing the cache through Update.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    const out = vec4.alloc();
    try
    {
      this.Update(time, out);
    }
    finally
    {
      vec4.unalloc(out);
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
    vec4.copy(this.value, out);
    return out;
  }

  /**
   * Combines child colors using Carbon's multiply or add operation.
   * Carbon: TriColorSequencer::GetValueAt (trinity/trinity/TriSequencer.cpp:364-372): routes on the operator.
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
    if (this.operator === TRIOPERATOR.TRIOP_MULTIPLY)
    {
      return this._GetValueAtMult(time, out);
    }

    return this._GetValueAtAdd(time, out);
  }

  /**
   * Multiplies the children's colors, starting from opaque white.
   * Carbon: TriColorSequencer::GetValueAtMult(Color*, double) (trinity/trinity/TriSequencer.cpp:374-390).
   * JavaScript retains seconds-first/output-last calls.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  _GetValueAtMult(time, out)
  {
    vec4.set(out, 1, 1, 1, 1);
    vec4.set(this._childValue, 0, 0, 0, 0);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt(time, this._childValue);
      vec4.multiply(out, out, this._childValue);
    }

    return out;
  }

  /**
   * Adds the children's colors.
   * Carbon: TriColorSequencer::GetValueAtAdd(Color*, double) (trinity/trinity/TriSequencer.cpp:392-406).
   * Quirk (TriSequencer.cpp:396): the double overload seeds the sum with opaque white where the Be::Time overload (TriSequencer.cpp:353) seeds zero; reproduced, so an additive sequencer sampled in seconds is offset by white. TriCurveSet drives UpdateValue(double), so this is the path real assets take.
   * JavaScript retains seconds-first/output-last calls.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  _GetValueAtAdd(time, out)
  {
    vec4.set(out, 1, 1, 1, 1);
    vec4.set(this._childValue, 0, 0, 0, 0);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt(time, this._childValue);
      vec4.add(out, out, this._childValue);
    }

    return out;
  }

  /**
   * Carbon's Update(Be::Time) (TriSequencer.cpp:303-310): samples the tick overload and caches it. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination color.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update__Ticks(time, out)
  {
    this.GetValueAt__Ticks(time, out);
    vec4.copy(this.value, out);
    return out;
  }

  /**
   * Carbon's GetValueAt(Be::Time) (TriSequencer.cpp:322-330): routes on the operator. JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination color.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt__Ticks(time, out)
  {
    if (this.operator === TRIOPERATOR.TRIOP_MULTIPLY)
    {
      return this._GetValueAtMult__Ticks(time, out);
    }

    return this._GetValueAtAdd__Ticks(time, out);
  }

  /**
   * Multiplies the children's colors sampled through their Be::Time overloads, starting from opaque white.
   * Carbon: TriColorSequencer::GetValueAtMult(Color*, Be::Time) (trinity/trinity/TriSequencer.cpp:332-347).
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination color.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  _GetValueAtMult__Ticks(time, out)
  {
    vec4.set(out, 1, 1, 1, 1);
    vec4.set(this._childValue, 0, 0, 0, 0);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt__Ticks(time, this._childValue);
      vec4.multiply(out, out, this._childValue);
    }

    return out;
  }

  /**
   * Adds the children's colors sampled through their Be::Time overloads, starting from zero (the double overload starts from white; see _GetValueAtAdd).
   * Carbon: TriColorSequencer::GetValueAtAdd(Color*, Be::Time) (trinity/trinity/TriSequencer.cpp:349-362).
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. No
   *   overloading on argument type: Carbon's Be::Time overload has its own name.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Destination color.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  _GetValueAtAdd__Ticks(time, out)
  {
    vec4.set(out, 0, 0, 0, 0);
    vec4.set(this._childValue, 0, 0, 0, 0);
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      curve.GetValueAt__Ticks(time, this._childValue);
      vec4.add(out, out, this._childValue);
    }

    return out;
  }

  /**
   * Gets the longest duration exposed by a child function: each cast to ITriDuration, else to ITriCurveLength
   * (FunctionLength, TriSequencer.cpp:11-25; TriColorSequencer::Length, :292-300).
   *
   * @implemented
   * @returns {number} Greatest child duration.
   * @carbon
   */
  Length()
  {
    const silent = BlueClasses.BLUEQIOPT.BEQI_SILENT;
    let maxDuration = 0;
    const functions = this.functions;
    for (let i = 0; i < functions.length; i++)
    {
      const curve = functions[i];
      const candidate = blue.classes.QueryThisInterface(curve, ITriDuration, curve.constructor, silent)
        ?? blue.classes.QueryThisInterface(curve, ITriCurveLength, curve.constructor, silent);
      const duration = candidate !== null ? candidate.Length() : 0;
      if (duration > maxDuration) maxDuration = duration;
    }
    return maxDuration;
  }

  /**
   * Shared operator constants exposed as a class-level convenience.
   * @type {Object<string, number>}
   */
  static TRIOPERATOR = TRIOPERATOR;

}

// Native query table deliberately omits the concrete class.
