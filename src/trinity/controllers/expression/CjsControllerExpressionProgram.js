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
// Tr2ControllerExpression::GetExpressionTermInfo (Tr2ControllerExpression.cpp:597-627), in its order and words; a
// Tr2ExpressionTermInfo::StringFunction term is kind "stringFunction" (Tr2ExpressionTermInfo.h:12-17).
const SERVER_TIME_ARGUMENTS = "year, month, day, hour, minute, second";
const SERVER_TIME_DESCRIPTION = "args are: ( yyyy, mm, dd, hh, mm, ss )  use '-1' to ignore specific args";
const CONTROLLER_EXPRESSION_TERMS = [
  ["Controller", "StateTime", "function", null, "time in seconds the current state is running"],
  ["Controller", "AnimationTime", "stringFunction", "name",
    "geometry animation duration (in seconds) for the given name"],
  ["Controller", "CurveSetTime", "stringFunction", "name",
    "duration (in seconds) of the curve set with the given name"],
  ["Controller", "GetExternalControllerVariable", "function", "name, defaultValue",
    "Peek into another controller and get the value, if value is not found returns the default value"],
  ["Controller", "IsAnimationPlaying", "stringFunction", "name",
    "return 1 if the geometry animation in the given layer is playing; 0 otheriwise"],
  ["Controller", "ShipSpeed", "function", null, "owning ship speed"],
  ["Controller", "ShipMaxSpeed", "function", null, "owning ship maximum speed"],
  ["Controller", "ShipBoosterIntensity", "function", null, "Owning ships boosters intensity"],
  ["Controller", "Random", "function", "min, max", "returns a random from 'min'-'max-1' "],
  ["Controller", "KillCount", "function", null, "Owning ship kill count"],
  ["Controller", "BoundingSphereRadius", "function", null, "Owning object's bounding sphere radius"],
  ["GraphicSettings", "ShaderQuality", "function", null,
    "User shader quality setting, low = 0, medium = 1, high = 2"],
  ["DateTime", "IsWeekend", "function", null, "is it the weekend (output: 1.0 = yes, 0.0 = no)"],
  ["DateTime", "ServerYear", "function", null, "returns a year for current server time"],
  ["DateTime", "ServerMonth", "function", null, "returns a month (1-12) for current server time"],
  ["DateTime", "ServerDay", "function", null, "returns a day of month (1-31) for current server time"],
  ["DateTime", "ServerDayOfWeek", "function", null, "returns a day of week (1-7) for current server time"],
  ["DateTime", "ServerHour", "function", null, "returns an hour (0-23) for current server time"],
  ["DateTime", "ServerMinute", "function", null, "returns a minute (0-60) for current server time"],
  ["DateTime", "ServerSecond", "function", null, "returns a second (0-60) for current server time"],
  ["DateTime", "ServerTimePhase", "function", "period",
    "returns seconds phase in a server time period of the given length"],
  ["DateTime", "ServerTimeGreaterThan", "function", SERVER_TIME_ARGUMENTS, SERVER_TIME_DESCRIPTION],
  ["DateTime", "ServerTimeLessThanOrEqual", "function", SERVER_TIME_ARGUMENTS, SERVER_TIME_DESCRIPTION],
  ["DateTime", "ServerTimeEqual", "function", SERVER_TIME_ARGUMENTS, SERVER_TIME_DESCRIPTION],
  ["DateTime", "DaysSinceServerTime", "function", "year, month, day",
    "(yyyy, mm, dd). usable before and after event. -bigNumb = invalid date, -1 to default to current server-Y/M/D"]
].map(([group, name, kind, parameters, description]) => ({
  group,
  name,
  kind,
  ...(parameters ? { parameters } : {}),
  description
}));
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
   *   The compile resolved each call's function and sized its value array, so the walk allocates nothing; the caller
   *   keeps the context and refreshes it.
   * @param {object} context The values and functions the expression reads.
   * @returns {number} The value.
   */
  Evaluate(context)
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
   * @param {object} context The values and functions the expression reads.
   * @returns {boolean} Whether the value is a nonempty string or a nonzero number.
   */
  EvaluateBoolean(context)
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
   * Creates the evaluation context a controller expression's owner (an expression, an action) keeps and refreshes
   * for each evaluation, in place of Carbon's externals array of variable buffer, owner, state machine and extra
   * buffer (Tr2ControllerExpression.cpp:572). The extra buffer's fields are the action and its state time
   * (Tr2ActionAnimateValue.cpp:12-16). Every controller-side context has this one shape; an owner leaves the fields
   * it has no value for at null and 0, which read as an absent field reads.
   *
   * @returns {{controller: object|null, owner: object|null, stateMachine: object|null, action: object|null, stateTime: number}}
   *   A new context record.
   */
  static createContext()
  {
    return {
      controller: null,
      owner: null,
      stateMachine: null,
      action: null,
      stateTime: 0
    };
  }

  /**
   * Creates the mutable per-action cache record that compileCached and
   * refreshActionContext operate on, holding the last compiled program, its
   * source and functions, the action's start and last evaluation times, and
   * the evaluation context the action keeps.
   *
   * @returns {object} A fresh record of controller, program, source, functions, startTime, lastTime and context.
   */
  static createRuntimeState()
  {
    return {
      controller: null,
      program: null,
      source: "",
      functions: null,
      startTime: 0,
      lastTime: 0,
      context: CjsControllerExpressionProgram.createContext()
    };
  }

  /**
   * Recompiles into the supplied runtime state only when the expression text or
   * its functions object has changed, so evaluation never parses. A caller
   * keeps one functions object for this to compare.
   *
   * @param {object} state The runtime state record holding program, source and functions.
   * @param {string} expression The expression source.
   * @param {number} emptyValue The value an empty expression evaluates to.
   * @param {object|null} functions Extra functions by name, or null.
   * @returns {CjsControllerExpressionProgram} The state's program.
   */
  static compileCached(state, expression, emptyValue, functions)
  {
    if (!state.program || state.source !== expression || state.functions !== functions)
    {
      state.program = this.Compile(expression, { emptyValue, functions });
      state.source = expression;
      state.functions = functions;
    }
    return state.program;
  }

  /**
   * Refreshes an action's kept evaluation context (the runtime state's
   * `context`) and returns it: the controller, its owner and the action, with
   * `stateTime` derived from the runtime state's start and last Blue frame
   * times (ticks) with TimeAsFloat, as Carbon's actions fill their extra buffer
   * (`Tr2ActionAnimateValue.cpp:97`). Like Carbon's, the context carries no
   * clock (the time functions read blue.os); its state machine stays null.
   *
   * @param {object} controller The action's controller.
   * @param {object|null} owner The controller's owner.
   * @param {object} state The runtime state record with startTime and lastTime in Blue ticks, and the context.
   * @param {object} action The action evaluating.
   * @returns {object} The runtime state's context.
   */
  static refreshActionContext(controller, owner, state, action)
  {
    const context = state.context;
    context.controller = controller;
    context.owner = owner;
    context.action = action;
    context.stateTime = CcpTime.timeAsFloat(state.lastTime - state.startTime);
    return context;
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
   * Appends a fresh record of each controller, graphics-setting and server-date
   * expression term to an editor term list, as Carbon pushes all 25 on every call
   * (Tr2ControllerExpression.cpp:597-627), then the `Curve` term when the caller
   * declares a curve (Tr2ActionAnimateValue.cpp:159).
   *
   * @param {object[]} out The term list appended to.
   * @param {object} [options] Set curve to add the Curve term.
   */
  static addControllerTermInfo(out, options = {})
  {
    for (const term of CONTROLLER_EXPRESSION_TERMS)
    {
      out.push({ ...term });
    }
    if (options.curve)
    {
      out.push({
        group: "Controller",
        name: "Curve",
        kind: "function",
        parameters: "x",
        description: "action curve value at time x"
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
