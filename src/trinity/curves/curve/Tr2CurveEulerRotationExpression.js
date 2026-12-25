import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Curves/Tr2CurveEulerRotationExpression.h
// Source: trinity/trinity/Curves/Tr2CurveEulerRotationExpression.cpp
import { fromYawPitchRollCarbon, quat } from "#math/quat";
import { ITriFunction, ITriQuaternionFunction, ITriScalarFunction, IInitialize, BlueList } from "#blue";
import { meta, type } from "#schema";
import { CjsControllerExpressionProgram } from "../../controllers/expression/CjsControllerExpressionProgram.js";
import { TriPerlinCurve } from "./TriPerlinCurve.js";

/** The stored expression member of each component, by component index (yaw, pitch, roll). */
const EXPRESSION_MEMBERS = [ "_expressionYaw", "_expressionPitch", "_expressionRoll" ];

/**
 * Quaternion curve built from three independently compiled expressions producing
 * yaw, pitch and roll in radians at time divided by timeScale.
 */
@be.define({
  name: "Tr2CurveEulerRotationExpression",
  // Tr2CurveEulerRotationExpression.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ ITriQuaternionFunction, IInitialize ],
  interfaces: [ ITriQuaternionFunction, ITriFunction, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "expressionYaw", be.PERSISTONLY, "_expressionYaw" ],
    [ be.PROP, "expressionYaw" ],
    [ be.ATTR, "expressionPitch", be.PERSISTONLY, "_expressionPitch" ],
    [ be.PROP, "expressionPitch" ],
    [ be.ATTR, "expressionRoll", be.PERSISTONLY, "_expressionRoll" ],
    [ be.PROP, "expressionRoll" ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.ATTR, "inputs", be.READ | be.PERSIST ],
    [ be.ATTR, "input1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "input2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "input3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "input4", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ],
    [ be.METHOD, "ResetRandomConstant", be.WRAP ],
    [ be.METHOD, "GetExpressionTermInfo", be.WRAP ],
    [ be.METHOD, "EvaluateExpression", be.WRAP ]
  ]
})
@meta.ui({
  icon: "tree/CurveExpression.png"
})
export class Tr2CurveEulerRotationExpression extends ITriQuaternionFunction
{
  /**
   * Authored curve label stored as native std::string.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Persisted yaw source text backing the live expressionYaw property.
   * @type {string}
   */
  @type.expression
  @meta.ui({
    widget: "expression"
  })
  @meta.ui({
    widget: "expression"
  })
  _expressionYaw = "";

  /**
   * Gets the live yaw expression text. @returns {string} Source text.
   *
   * @implemented
   */
  @type.expression
  get expressionYaw()
  {
    return this.GetExpressionYaw();
  }

  /**
   * Writes through the compile/commit setter. @param {string} expression Source text.
   *
   * @implemented
   */
  set expressionYaw(expression)
  {
    this.SetExpressionYaw(expression);
  }

  /**
   * Persisted pitch source text backing the live expressionPitch property.
   * @type {string}
   */
  @type.expression
  @meta.ui({
    widget: "expression"
  })
  _expressionPitch = "";

  /**
   * Gets the live pitch expression text. @returns {string} Source text.
   *
   * @implemented
   */
  @type.expression
  get expressionPitch()
  {
    return this.GetExpressionPitch();
  }

  /**
   * Writes through the compile/commit setter. @param {string} expression Source text.
   *
   * @implemented
   */
  set expressionPitch(expression)
  {
    this.SetExpressionPitch(expression);
  }

  /**
   * Persisted roll source text backing the live expressionRoll property.
   * @type {string}
   */
  @type.expression
  _expressionRoll = "";

  /**
   * Gets the live roll expression text. @returns {string} Source text.
   *
   * @implemented
   */
  @type.expression
  get expressionRoll()
  {
    return this.GetExpressionRoll();
  }

  /**
   * Writes through the compile/commit setter. @param {string} expression Source text.
   *
   * @implemented
   */
  set expressionRoll(expression)
  {
    this.SetExpressionRoll(expression);
  }

  /**
   * Cached orientation quaternion produced from yaw, pitch and roll in radians.
   * @type {Float32Array}
   */
  @type.quat
  currentValue = quat.create();

  /**
   * Owned native scalar-function input list sampled by expression input lookup.
   * @type {BlueList<ITriScalarFunction>}
   */
  @type.list("ITriScalarFunction")
  inputs = new BlueList();

  /**
   * First authored scalar argument exposed to each rotation expression.
   * @type {number}
   */
  @type.float32
  input1 = 0;

  /**
   * Second authored scalar argument exposed to each rotation expression.
   * @type {number}
   */
  @type.float32
  input2 = 0;

  /**
   * Third authored scalar argument exposed to each rotation expression.
   * @type {number}
   */
  @type.float32
  input3 = 0;

  /**
   * Fourth authored scalar argument exposed to each rotation expression.
   * @type {number}
   */
  @type.float32
  input4 = 0;

  /**
   * Divisor applied before expression evaluation and implicit-time input sampling.
   * @type {number}
   * @carbon
   */
  timeScale = 1;

  /**
   * Random draws delegate to the matching generator in global/math/random.js.
   * @type {number}
   * @carbon
   */
  randomConstant = carbonRandom.triFloatRandom01();

  /**
   * Compiled JavaScript expression programs for yaw, pitch and roll; null means no program.
   * @type {Array<CjsControllerExpressionProgram|null>}
   * @carbon
   */
  _programs = [null, null, null];

  /**
   * Source text of each successfully compiled program, used to detect pending recompilation.
   * @type {string[]}
   */
  _sources = ["", "", ""];

  /**
   * The last stored source Compile found does not compile, for each component, so a sample does not parse it again.
   * @type {string[]}
   */
  _failedSources = ["", "", ""];

  /**
   * The evaluation context _Context refreshes, as Carbon's m_arguments holds the time and the four inputs; made once.
   * @type {{curve: Tr2CurveEulerRotationExpression, self: Tr2CurveEulerRotationExpression, time: number, variables: {time: number, input1: number, input2: number, input3: number, input4: number}}}
   */
  _context = {
    curve: this,
    self: this,
    time: 0,
    variables: {
      time: 0,
      input1: 0,
      input2: 0,
      input3: 0,
      input4: 0
    }
  };

  /**
   * Most recent scaled evaluation time used by implicit-time input lookup.
   * @type {number}
   */
  _currentTime = 0;

  /**
   * Replays nonempty stored source through setters after clearing each backing field.
   * Uses the existing JavaScript parser; a failed compile retains its old program.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    for (let index = 0; index < 3; index++)
    {
      const expression = this.GetExpression(index);
      if (expression !== "")
      {
        this[EXPRESSION_MEMBERS[index]] = "";
        this.SetExpression(index, expression);
      }
    }
    return true;
  }

  /**
   * Updates the cached quaternion.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.GetValue(time, this.currentValue);
  }

  /**
   * Updates the cache and copies to a caller destination using the JavaScript output convention.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update(time, out)
  {
    this.GetValue(time, this.currentValue);
    return quat.copy(out, this.currentValue);
  }

  /**
   * Preserves the native GetValueAt alias via the JavaScript caller-output convention.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt(time, out)
  {
    return this.GetValue(time, out);
  }

  /**
   * Samples the three programs with the JavaScript AST evaluator and converts them to a quaternion in `out`.
   * Compile() first compiles stored source whose program is missing or stale, which Carbon does not do.
   *
   * @adapted
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination.
   * @returns {Float32Array} The destination.
   */
  GetValue(time, out)
  {
    this.Compile();
    const context = this.GetContext(time);
    return fromYawPitchRollCarbon(out, Tr2CurveEulerRotationExpression._evaluate(this._programs[0], context), Tr2CurveEulerRotationExpression._evaluate(this._programs[1], context), Tr2CurveEulerRotationExpression._evaluate(this._programs[2], context));
  }

  /**
   * Retains the native no-op first derivative.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time.
   * @param {Float32Array} out Destination.
   * @returns {Float32Array} Unchanged destination.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return out;
  }

  /**
   * Retains the native no-op second derivative.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused time.
   * @param {Float32Array} out Destination.
   * @returns {Float32Array} Unchanged destination.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return out;
  }

  /**
   * Reads one stored component expression. @param {number} index Component index. @returns {string} Source.
   *
   * @implemented
   * @carbon
   */
  GetExpression(index)
  {
    return this[EXPRESSION_MEMBERS[index]];
  }

  /**
   * Compiles nonempty source before committing it; invalid source preserves the old
   * source/program and empty source retains the old program. Uses the existing JS parser.
   *
   * @adapted CcpParser's bytecode program and temp arena are an AST program in JavaScript; the compile is given no
   *   externals, so the shared default functions and constants and any variable name parse, where Carbon's Parse
   *   takes this class's functions, variables and constants; records the compiled source in _sources for Compile;
   *   not yet ported: the error log on an invalid expression.
   * @param {number} index Component index.
   * @param {string} expression Source text.
   * @returns {void}
   * @carbon
   */
  SetExpression(index, expression)
  {
    const field = EXPRESSION_MEMBERS[index];
    if (expression === "")
    {
      this[field] = expression;
      return;
    }
    const program = CjsControllerExpressionProgram.Compile(expression, { emptyValue: 0 });
    if (!program.IsValid()) return;
    this._programs[index] = program;
    this._sources[index] = expression;
    this[field] = expression;
  }

  /**
   * Gets the stored yaw expression text. @returns {string} Source text.
   *
   * @implemented
   * @carbon
   */
  GetExpressionYaw()
  {
    return this.GetExpression(0);
  }

  /**
   * Gets the stored pitch expression text. @returns {string} Source text.
   *
   * @implemented
   * @carbon
   */
  GetExpressionPitch()
  {
    return this.GetExpression(1);
  }

  /**
   * Gets the stored roll expression text. @returns {string} Source text.
   *
   * @implemented
   * @carbon
   */
  GetExpressionRoll()
  {
    return this.GetExpression(2);
  }

  /**
   * Sets the yaw expression through the adapted parser/commit contract.
   *
   * @implemented
   * @param {string} expression Source text.
   * @returns {void}
   * @carbon
   */
  SetExpressionYaw(expression)
  {
    this.SetExpression(0, expression);
  }

  /**
   * Sets the pitch expression through the adapted parser/commit contract.
   *
   * @implemented
   * @param {string} expression Source text.
   * @returns {void}
   * @carbon
   */
  SetExpressionPitch(expression)
  {
    this.SetExpression(1, expression);
  }

  /**
   * Sets the roll expression through the adapted parser/commit contract.
   *
   * @implemented
   * @param {string} expression Source text.
   * @returns {void}
   * @carbon
   */
  SetExpressionRoll(expression)
  {
    this.SetExpression(2, expression);
  }

  /**
   * Carbon's GetInputValue( index ): the n-th input sampled at the current
   * context time; zero for an out-of-range index.
   *
   * @implemented
   * @param {number} index Input index.
   * @returns {number}
   * @carbon
   */
  GetInputValue(index)
  {
    return this.GetInputValue__Time(index, this._currentTime);
  }

  /**
   * Carbon's GetInputValue( index, time ): the n-th input sampled at time; zero for an out-of-range index.
   *
   * @implemented
   * @param {number} index Input index.
   * @param {number} time Sample time.
   * @returns {number}
   * @carbon
   */
  GetInputValue__Time(index, time)
  {
    index |= 0;
    if (index < 0 || index >= this.inputs.length)
    {
      return 0;
    }
    return this.inputs[index].GetValueAt(Math.fround(time));
  }

  /**
   * Gets this curve's per-instance random constant, which stays fixed until
   * ResetRandomConstant is called so `randomConstant` expressions are stable
   * over time; 0.21 while the expressionCurveFakeRandom setting is on (Tr2CurveEulerRotationExpression.cpp:213-223).
   * The setting is held on TriPerlinCurve.
   *
   * @implemented
   * @returns {number} Cached random constant.
   * @carbon
   */
  GetRandomConstant()
  {
    if (TriPerlinCurve.expressionCurveFakeRandom)
    {
      return Math.fround(0.21);
    }
    else
    {
      return this.randomConstant;
    }
  }

  /**
   * Draws from the shared native-compatible CRT stream. @returns {void}
   *
   * @implemented
   */
  @meta.ui({
    icon: "timeline/refreshrandom.png",
    favorite: true
  })
  ResetRandomConstant()
  {
    this.randomConstant = carbonRandom.triFloatRandom01();
  }

  /**
   * Gets the curve expression terms offered to an editor, including `radians`
   * because this curve's outputs are angles. Uses the shared JavaScript term schema.
   *
   * @adapted
   * @returns {Array} Editor term descriptors.
   */
  GetExpressionTermInfo()
  {
    return CjsControllerExpressionProgram.getCurveTermInfo({
      includeRadians: true
    });
  }

  /**
   * Compiles and evaluates an arbitrary expression against this curve's current arguments
   * (the time of the last sample and the inputs), changing nothing; uses the JavaScript parser. An expression that does
   * not parse, the empty one included, throws the parse error, as the Python wrap raises Carbon's value-error result.
   *
   * @adapted JavaScript has no reference out-parameter: returns the value, passed through Number(), and throws the
   *   parse error for Carbon's BlueStdResult value error; the compile is given no externals, so the shared default
   *   functions and constants and any variable name parse.
   * @param {string} expression Source text.
   * @returns {number} Evaluation result, NaN included.
   * @throws {CjsControllerExpressionCompileError} The parse error when the expression does not parse.
   */
  EvaluateExpression(expression)
  {
    const program = CjsControllerExpressionProgram.Compile(expression, { allowEmpty: false });
    return Number(program.Evaluate(this._Context(this._currentTime)));
  }

  /**
   * Compiles changed nonempty persisted source for hydration without Initialize.
   * Only successful compilation advances the source associated with each program.
   * Retained programs survive empty source and failed initialization. Invalid text
   * is not compiled again on later samples, as the same text fails the same way.
   * @returns {void}
   */
  Compile()
  {
    for (let index = 0; index < 3; index++)
    {
      const expression = this.GetExpression(index);
      if (expression !== "" && expression !== this._failedSources[index]
        && (!this._programs[index] || this._sources[index] !== expression))
      {
        this.SetExpression(index, expression);
        if (this._sources[index] !== expression) this._failedSources[index] = expression;
      }
    }
  }

  /**
   * Refreshes the evaluation context for a sample, dividing the caller time by
   * timeScale, recording it as the current input time, and exposing it alongside
   * input1..input4 as expression variables.
   * @param {number} time Time in seconds.
   * @returns {object} The kept JavaScript evaluation context.
   */
  GetContext(time)
  {
    // Carbon: m_arguments.m_time = float( time / m_timeScale ) (Tr2CurveEulerRotationExpression.cpp:120).
    const scaledTime = Math.fround(time / this.timeScale);
    this._currentTime = scaledTime;
    return this._Context(scaledTime);
  }

  /**
   * Ours: the kept evaluation context refreshed at a scaled time, as Carbon's `m_arguments` holds it: the time and
   * input1..input4.
   *
   * @param {number} scaledTime The time, already divided by timeScale.
   * @returns {object} The context: the curve as curve and self, the time, and the time and input1..input4 variables.
   */
  _Context(scaledTime)
  {
    const context = this._context;
    const variables = context.variables;
    context.time = scaledTime;
    variables.time = scaledTime;
    variables.input1 = this.input1;
    variables.input2 = this.input2;
    variables.input3 = this.input3;
    variables.input4 = this.input4;
    return context;
  }

  /**
   * Evaluates one angle program. A missing program gives 0, as Carbon skips it and keeps the zero component
   * (Tr2CurveEulerRotationExpression.cpp:126-130); a NaN result is returned as NaN.
   * @param {CjsControllerExpressionProgram|null} program Cached program; only a valid program is stored.
   * @param {object} context Evaluation context.
   * @returns {number} Angle value.
   */
  static _evaluate(program, context)
  {
    return program === null ? 0 : Number(program.Evaluate(context));
  }
}

// Exact native exposure table; no inherited exposure chain.
