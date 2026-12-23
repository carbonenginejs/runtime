// Source: parser/include/ccpparser.h (CcpParser::Parse, Program, Observer)
// Behavioral reference: ccpwgl/src/unsupported/state/expression/Tr2ExpressionProgram.js
//
// This IS a port of Carbon's expression program, and the contract is Carbon's:
// parse an expression against a set of externals, evaluate it, and report the
// variables and functions it referenced. Carbon reports those through
// Observer::OnVariable/OnFunction; we expose the same names for dirty tracking.
//
// THE REPRESENTATION DIFFERS, AND THAT IS THE BROWSER CONSTRAINT. Carbon
// compiles to bytecode - Program holds a std::vector<uint8_t> and evaluates it
// with a caller-supplied temp arena (ccpparser.h:26-40). The JavaScript
// shortcut equivalent to that is new Function / eval, which is unavailable
// under a content security policy and is a code-injection surface for
// expressions arriving in asset data. So this compiles to an AST and walks it.
// The file is long because the bytecode VM is absent, not because it is a
// second design.
//
// An earlier version of this comment said Carbon has Tr2ControllerExpression
// and no Tr2ExpressionProgram runtime class. That is true of trinity/ and
// false of Carbon: CcpParser lives in the parser repo. It was read as evidence
// of invention during the 2026-09-04 fidelity audit. Carbon is 32 repositories.
import { CcpTime } from "#blue";
import { CjsControllerExpressionParser } from "./CjsControllerExpressionParser.js";
import { DaysSinceServerTime, EvaluateNode, GetExternalControllerVariable, HasFunction, HasProperty, IsFunctionPure, ToBoolean, ToNumber } from "./expressionRuntime.js";
import { meta } from "#schema";
const CONTROLLER_EXPRESSION_TERMS = [
  ["Controller", "StateTime", "time in seconds the current state is running"],
  ["Controller", "AnimationTime", "geometry animation duration for the given name"],
  ["Controller", "CurveSetTime", "duration in seconds of the named curve set"],
  ["Controller", "GetExternalControllerVariable", "external controller variable lookup"],
  ["Controller", "IsAnimationPlaying", "returns 1 if the named animation layer is playing"],
  ["Controller", "ShipSpeed", "owning ship speed"],
  ["Controller", "ShipMaxSpeed", "owning ship maximum speed"],
  ["Controller", "ShipBoosterIntensity", "owning ship booster intensity"],
  ["Controller", "Random", "random integer from min to max - 1"],
  ["Controller", "KillCount", "owning ship kill count"],
  ["Controller", "BoundingSphereRadius", "owning object's bounding sphere radius"],
  ["GraphicSettings", "ShaderQuality", "user shader quality setting"],
  ["DateTime", "IsWeekend", "returns 1 on Saturday or Sunday"],
  ["DateTime", "ServerYear", "current server year"],
  ["DateTime", "ServerMonth", "current server month"],
  ["DateTime", "ServerDay", "current server day of month"],
  ["DateTime", "ServerDayOfWeek", "current server day of week"],
  ["DateTime", "ServerHour", "current server hour"],
  ["DateTime", "ServerMinute", "current server minute"],
  ["DateTime", "ServerSecond", "current server second"],
  ["DateTime", "ServerTimePhase", "seconds phase in a server-time period"],
  ["DateTime", "ServerTimeGreaterThan", "server-time comparison"],
  ["DateTime", "ServerTimeLessThanOrEqual", "server-time comparison"],
  ["DateTime", "ServerTimeEqual", "server-time equality comparison"],
  ["DateTime", "DaysSinceServerTime", "days since the supplied server date"]
].map(([group, name, description]) => ({ group, name, description, kind: "function" }));
const CURVE_EXPRESSION_TERMS = [
  ["Random", "fractal", "function", "x, alpha, beta, n", "fractal noise"],
  ["Random", "noise", "function", "x", "simple one-octave noise"],
  ["Random", "randomConstant", "function", "a, b", "random per-curve constant in range [a, b)"],
  ["Random", "randconst", "function", "a, b", "random per-curve constant in range [a, b)"],
  ["Random", "random", "function", "a, b", "random value in range [a, b)"],
  ["Random", "randhash", "function", "a, b, x", "random value in range [a, b) based on value x"],
  ["Inputs", "input", "function", "n", "n-th input curve value at current time"],
  ["Inputs", "inputAt", "function", "n, t", "input curve value at time t"],
  ["Math", "clamp", "function", "x, min, max", "value x clamped to [min, max] range"],
  ["Inputs", "input1", "variable", null, "input1 attribute"],
  ["Inputs", "input2", "variable", null, "input2 attribute"],
  ["Inputs", "input3", "variable", null, "input3 attribute"],
  ["Inputs", "input4", "variable", null, "input4 attribute"],
  ["Inputs", "time", "variable", null, "current time"],
  ["Math", "pi", "variable", null, "Pi value"],
  ["Math", "pi2", "variable", null, "Pi x 2 value"]
].map(([group, name, kind, parameters, description]) => ({
  group,
  name,
  kind,
  ...(parameters ? { parameters } : {}),
  description
}));
/**
 * Compiles a Carbon controller or curve expression into an AST and evaluates it
 * without dynamic JavaScript eval, exposing the referenced variable and function
 * names for dirty tracking.
 *
 * Modelled on: CcpParser::Program (parser/include/ccpparser.h:25)
 */
export class CjsControllerExpressionProgram
{
  /** The expression text. */
  source = "";

  /** The compile options. */
  options = {};

  /** The parsed AST, or null when compilation failed. */
  ast = null;

  /** The compile error message, or empty. */
  error = "";

  /** The variable names the program references. */
  variableNames = new Set();

  /** The function names the program references. */
  functionNames = new Set();

  /** The compile error, or null. */
  _error = null;

  /**
   * Creates a program and immediately compiles the supplied source; compilation
   * failures are captured in `error` rather than thrown.
   *
   * @param {string} [source] The expression.
   * @param {object} [options] The externals, functions and the empty-expression policy.
   */
  constructor(source = "", options = {})
  {
    this.Compile(source, options);
  }

  /**
   * Compiles a constrained expression into an AST.
   * Set options.allowEmpty to false to require an expression, as Carbon does;
   * other callers retain the existing emptyValue fallback.
   *
   * Carbon: CcpParser::Parse (parser/include/ccpparser.h:19-23)
   *
   * @adapted Carbon's free Parse fills a Program from the expression and its externals; here the program parses its own source, with the externals in its options.
   * @param {string} [source] The expression.
   * @param {object} [options] The externals and the empty-expression policy.
   * @returns {CjsControllerExpressionProgram} This program.
   */
  Compile(source = this.source, options = this.options)
  {
    this.source = source || "";
    this.options = options || {};
    this.error = "";
    this._error = null;
    this.variableNames.clear();
    this.functionNames.clear();
    if (!this.source && this.options.allowEmpty !== false)
    {
      this.ast = {
        type: "literal",
        value: this.options.emptyValue ?? 1
      };
      return this;
    }
    try
    {
      const parser = new CjsControllerExpressionParser(this.source, this.options);
      this.ast = parser.Parse();
      this.variableNames = parser.variableNames;
      this.functionNames = parser.functionNames;
    }
    catch (err)
    {
      this.ast = null;
      this._error = err instanceof Error ? err : new Error(String(err));
      this.error = this._error.message;
    }
    return this;
  }

  /**
   * Evaluates the compiled expression without using dynamic JavaScript eval.
   *
   * Carbon: CcpParser::Program::Eval (parser/include/ccpparser.h:29)
   *
   * @adapted Carbon runs bytecode over extern data and a temp arena; this walks the AST over a context object, as a content security policy allows no eval.
   * @param {object} [context] The values and functions the expression reads.
   * @returns {number} The value.
   */
  Evaluate(context = {})
  {
    if (!this.ast)
    {
      if (this._error)
      {
        throw this._error;
      }
      return 0;
    }
    return EvaluateNode(this.ast, context, this);
  }

  /**
   * Evaluates the compiled expression as a Carbon-style numeric boolean.
   *
   * @param {object} [context] The values and functions the expression reads.
   * @returns {boolean} Whether the value is a nonempty string or a nonzero number.
   */
  EvaluateBoolean(context = {})
  {
    return ToBoolean(this.Evaluate(context));
  }

  /**
   * Checks whether the expression compiled successfully.
   *
   * Carbon: CcpParser::Program::IsValid (parser/include/ccpparser.h:32)
   *
   * @implemented
   * @returns {boolean} Whether it compiled.
   */
  IsValid()
  {
    return !!this.ast && !this.error;
  }

  /**
   * Gets variable names referenced by the expression.
   *
   * Carbon: CcpParser::Observer::OnVariable (parser/include/ccpparser.h:15)
   *
   * @adapted Carbon reports each variable to an observer during Parse; the program keeps the names for its callers' dirty tracking.
   * @returns {string[]} The names.
   */
  GetVariableNames()
  {
    return Array.from(this.variableNames);
  }

  /**
   * Gets function names referenced by the expression.
   *
   * Carbon: CcpParser::Observer::OnFunction (parser/include/ccpparser.h:16)
   *
   * @adapted Carbon reports each function to an observer during Parse; the program keeps the names for its callers' dirty tracking.
   * @returns {string[]} The names.
   */
  GetFunctionNames()
  {
    return Array.from(this.functionNames);
  }

  /**
   * Checks whether any referenced function can change without variable dirties.
   *
   * @returns {boolean} Whether any referenced function is not pure.
   */
  HasNonPureFunctions()
  {
    for (const name of this.functionNames)
    {
      if (!IsFunctionPure(name, this.options))
      {
        return true;
      }
    }
    return false;
  }

  /**
   * Creates the mutable per-action cache record that compileCached and
   * makeActionContext operate on, holding the last compiled program, its source,
   * and the action's start and last evaluation times.
   *
   * @returns {object} A fresh record of controller, program, source, startTime and lastTime.
   */
  static createRuntimeState()
  {
    return {
      controller: null,
      program: null,
      source: "",
      startTime: 0,
      lastTime: 0
    };
  }

  /**
   * Recompiles into the supplied runtime state only when the expression text has
   * changed, so per-frame evaluation does not re-parse.
   *
   * @param {object} state The runtime state record holding program and source.
   * @param {string} expression The expression source.
   * @param {number} [emptyValue] The value an empty expression evaluates to.
   * @param {object} [functions] Extra functions by name.
   * @returns {CjsControllerExpressionProgram} The state's program.
   */
  static compileCached(state, expression, emptyValue = 0, functions)
  {
    if (!state.program || state.source !== expression)
    {
      state.program = this.Compile(expression, { emptyValue, functions });
      state.source = expression;
    }
    return state.program;
  }

  /**
   * Builds the evaluation context for an action, deriving `stateTime` from the
   * runtime state's start and last Blue frame times (ticks) with TimeAsFloat,
   * as Carbon's actions do (`Tr2ActionAnimateValue.cpp:97`), and delegating to
   * the controller's own GetExpressionContext when it has one. Like Carbon's,
   * the context carries no clock (the time functions read blue.os).
   *
   * @param {object} controller The action's controller.
   * @param {object} owner The controller's owner.
   * @param {object} state The runtime state record with startTime and lastTime in Blue ticks.
   * @param {object} [extra] More context fields.
   * @returns {object} The evaluation context.
   */
  static makeActionContext(controller, owner, state, extra = {})
  {
    const stateTime = CcpTime.timeAsFloat(state.lastTime - state.startTime);
    if (controller.GetExpressionContext)
    {
      return controller.GetExpressionContext(owner, null, { ...extra, stateTime });
    }
    return {
      ...extra,
      controller,
      owner,
      stateTime
    };
  }

  /**
   * Samples an arbitrary curve-like object at a time, trying GetValueAt,
   * GetValue and Update in that order before falling back to a currentValue
   * property or a plain numeric coercion.
   *
   * @param {*} curve The curve-like object.
   * @param {number} time The time it is sampled at.
   * @returns {number} The finite value, or 0.
   */
  static getCurveValue(curve, time)
  {
    if (HasFunction(curve, "GetValueAt"))
    {
      return ToNumber(curve.GetValueAt(time));
    }
    if (HasFunction(curve, "GetValue"))
    {
      return ToNumber(curve.GetValue(time));
    }
    if (HasFunction(curve, "Update"))
    {
      return ToNumber(curve.Update(time));
    }
    return HasProperty(curve, "currentValue") ? ToNumber(curve.currentValue) : ToNumber(curve);
  }

  /**
   * Appends the controller, graphics-setting and server-date expression terms to
   * an editor term list, skipping group/name pairs already present and adding
   * the `Curve` term only when the caller declares a curve.
   *
   * @param {object[]} out The term list appended to.
   * @param {object} [options] Set curve to add the Curve term.
   */
  static addControllerTermInfo(out, options = {})
  {
    for (const term of CONTROLLER_EXPRESSION_TERMS)
    {
      if (!out.some(item => item.group === term.group && item.name === term.name))
      {
        out.push(term);
      }
    }
    if (options.curve && !out.some(item => item.group === "Controller" && item.name === "Curve"))
    {
      out.push({
        group: "Controller",
        name: "Curve",
        description: "action curve value at time x",
        kind: "function"
      });
    }
  }

  /**
   * Returns a fresh copy of the curve-expression term list for editor
   * autocompletion, optionally including the `radians` function.
   *
   * @param {object} [options] Set includeRadians to add the radians function.
   * @returns {object[]} The term records.
   */
  static getCurveTermInfo(options = {})
  {
    const terms = CURVE_EXPRESSION_TERMS.map(term => ({ ...term }));
    if (options.includeRadians)
    {
      terms.splice(9, 0, {
        group: "Math",
        name: "radians",
        kind: "function",
        parameters: "x",
        description: "convert x degrees to radians"
      });
    }
    return terms;
  }

  /**
   * Static factory that compiles expression source into a ready program, the
   * form callers use instead of constructing and compiling in two steps.
   *
   * @param {string} source The expression.
   * @param {object} [options] The externals, functions and the empty-expression policy.
   * @returns {CjsControllerExpressionProgram} The compiled program.
   */
  static Compile(source, options = {})
  {
    return new CjsControllerExpressionProgram(source, options);
  }
}

/**
 * Recursive-descent parser turning expression source into the AST evaluated by
 * CjsControllerExpressionProgram, collecting referenced variable and function
 * names and rejecting identifiers that could reach the JavaScript prototype
 * chain.
 */

meta.define(CjsControllerExpressionProgram, { name: "CjsControllerExpressionProgram" });
