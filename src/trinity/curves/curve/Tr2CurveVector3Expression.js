import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Curves/Tr2CurveVector3Expression.h
// Source: trinity/trinity/Curves/Tr2CurveVector3Expression.cpp
// Source: trinity/trinity/Curves/Tr2CurveVector3Expression_Blue.cpp
import { ITriColorFunction, ITriVectorFunction, ITriFunction, IInitialize, BlueList, ITriScalarFunction } from "#blue";
import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { CjsControllerExpressionProgram } from "../../controllers/expression/CjsControllerExpressionProgram.js";
import { TriPerlinCurve } from "./TriPerlinCurve.js";


/**
 * Vector curve whose x, y and z components are each produced by an independently
 * compiled expression evaluated at time divided by timeScale.
 *
 * Native inheritance and Blue query exposure are declared separately below.
 * Existing JavaScript expression parsing, random generation
 * and floating-point arithmetic remain adaptations; no native differential parity
 * is claimed. Sampling retains the seconds overloads with time-first output-buffer
 * signatures; Be::Time overloads remain unimplemented. Programs are not resources.
 */
@be.define({
  name: "Tr2CurveVector3Expression",
  // Tr2CurveVector3Expression.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ ITriColorFunction, ITriVectorFunction, IInitialize ],
  interfaces: [ ITriColorFunction, ITriVectorFunction, ITriFunction, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "expressionX", be.PERSISTONLY, "_expressionX" ],
    [ be.PROP, "expressionX" ],
    [ be.ATTR, "expressionY", be.PERSISTONLY, "_expressionY" ],
    [ be.PROP, "expressionY" ],
    [ be.ATTR, "expressionZ", be.PERSISTONLY, "_expressionZ" ],
    [ be.PROP, "expressionZ" ],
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
export class Tr2CurveVector3Expression extends ITriColorFunction
{
  /** Authored narrow-string name. */
  @type.string
  name = "";

  /** Native PERSISTONLY expression storage; readers bypass the live setter. */
  @type.expression
  @meta.ui({
    widget: "expression"
  })
  @meta.ui({
    widget: "expression"
  })
  _expressionX = "";

  /**
   * Live expression property, separate from persisted backing storage.
   *
   * @implemented
   * @returns {string} The x-component expression source.
   */
  @type.expression
  get expressionX()
  {
    return this.GetExpressionX();
  }

  /**
   * @implemented
   * @param {string} value Source compiled immediately by the native setter.
   */
  set expressionX(value)
  {
    this.SetExpressionX(value);
  }

  /** Native PERSISTONLY expression storage; readers bypass the live setter. */
  @type.expression
  @meta.ui({
    widget: "expression"
  })
  _expressionY = "";

  /**
   * Live expression property, separate from persisted backing storage.
   *
   * @implemented
   * @returns {string} The y-component expression source.
   */
  @type.expression
  get expressionY()
  {
    return this.GetExpressionY();
  }

  /**
   * @implemented
   * @param {string} value Source compiled immediately by the native setter.
   */
  set expressionY(value)
  {
    this.SetExpressionY(value);
  }

  /** Native PERSISTONLY expression storage; readers bypass the live setter. */
  @type.expression
  _expressionZ = "";

  /**
   * Live expression property, separate from persisted backing storage.
   *
   * @implemented
   * @returns {string} The z-component expression source.
   */
  @type.expression
  get expressionZ()
  {
    return this.GetExpressionZ();
  }

  /**
   * @implemented
   * @param {string} value Source compiled immediately by the native setter.
   */
  set expressionZ(value)
  {
    this.SetExpressionZ(value);
  }

  /** Cached value after the last update. */
  @type.vec3
  currentValue = vec3.create();

  /** Owned scalar input functions in native declaration order. */
  @type.list("ITriScalarFunction")
  inputs = new BlueList();

  /** First authored scalar argument. */
  @type.float32
  input1 = 0;

  /** Second authored scalar argument. */
  @type.float32
  input2 = 0;

  /** Third authored scalar argument. */
  @type.float32
  input3 = 0;

  /** Fourth authored scalar argument. */
  @type.float32
  input4 = 0;

  /**
   * Native runtime time scale; not an exposed member.
   *
   * @carbon
   */
  timeScale = 1;

  /**
   * Runtime random constant using the existing JavaScript random adapter.
   *
   * @carbon
   */
  randomConstant = carbonRandom.triFloatRandom01();

  /**
   * Compiled JavaScript component programs; no held resources.
   *
   * @carbon
   */
  _programs = [null, null, null];

  /** Last successfully compiled component sources, separate from hydrated backing text. */
  _compiledSources = ["", "", ""];

  /** Last scaled seconds value supplied to expression inputs. */
  _currentTime = 0;

  /**
   * Compiles nonempty persisted components through their indexed setter.
   *
   * @adapted uses the existing JavaScript expression program.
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
        this["_expression" + "XYZ"[index]] = "";
        this.SetExpression(index, expression);
      }
    }
    return true;
  }

  /**
   * Updates the cached vector value.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @carbon
   */
  UpdateValue(time)
  {
    this.GetValue(time, this.currentValue);
  }

  /**
   * Updates and returns the vector value.
   *
   * @adapted JavaScript cannot overload on argument type: one method serves Carbon's Color and Vector3 forms, zeroing
   *   alpha when `out` has a fourth component; takes time first and the output last, where Carbon takes the output
   *   pointer first.
   * @param {number} time Time in seconds.
   * @param {vec3} out Receives the value; a fourth component, when present, is set to 0.
   * @returns {vec3} out.
   * @carbon
   */
  Update(time, out)
  {
    this._sample(time, this.currentValue);
    vec3.copy(out, this.currentValue);
    if (out.length > 3)
    {
      out[3] = 0;
    }
    return out;
  }

  /**
   * Gets the vector value at a time.
   *
   * @adapted JavaScript cannot overload on argument type: one method serves Carbon's Color and Vector3 forms, zeroing
   *   alpha when `out` has a fourth component; takes time first and the output last, where Carbon takes the output
   *   pointer first.
   * @param {number} time Time in seconds.
   * @param {vec3} out Receives the value; a fourth component, when present, is set to 0.
   * @returns {vec3} out.
   * @carbon
   */
  GetValueAt(time, out)
  {
    return this._sample(time, out);
  }

  /**
   * Gets the vector value: the three programs evaluated with the JavaScript AST evaluator into `out`.
   * Compile() first compiles stored source whose program is missing or stale, which Carbon does not do.
   *
   * @adapted
   * @param {number} time Time in seconds.
   * @param {vec3} out Receives the value.
   * @returns {vec3} out.
   */
  GetValue(time, out)
  {
    this.Compile();
    const context = this.GetContext(time);
    out[0] = Tr2CurveVector3Expression._evaluate(this._programs[0], context);
    out[1] = Tr2CurveVector3Expression._evaluate(this._programs[1], context);
    out[2] = Tr2CurveVector3Expression._evaluate(this._programs[2], context);
    return out;
  }

  /**
   * Derivatives are not represented by Carbon expression curves.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Time in seconds; unused.
   * @param {vec3} out Left untouched.
   * @returns {vec3} out.
   * @carbon
   */
  GetValueDotAt(_time, out)
  {
    return out;
  }

  /**
   * Derivatives are not represented by Carbon expression curves.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Time in seconds; unused.
   * @param {vec3} out Left untouched.
   * @returns {vec3} out.
   * @carbon
   */
  GetValueDoubleDotAt(_time, out)
  {
    return out;
  }

  /**
   * Carbon's ITriVectorFunction GetValueDotAt(Be::Time); the class extends ITriColorFunction, so the vector-only
   * tick overloads are declared here. Like the double overload, it leaves out untouched.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused Blue ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} out
   * @carbon
   */
  GetValueDotAt__Ticks(_time, out)
  {
    return out;
  }

  /**
   * Carbon's ITriVectorFunction GetValueDoubleDotAt(Be::Time); leaves out untouched, like the double overload.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Unused Blue ticks.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} out
   * @carbon
   */
  GetValueDoubleDotAt__Ticks(_time, out)
  {
    return out;
  }

  /**
   * Expression curves do not have segment interpolation state.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first.
   * @param {number} _time Time in seconds; unused.
   * @param {vec3} out Left untouched.
   * @returns {vec3} out.
   * @carbon
   */
  InterpolatedPosition(_time, out)
  {
    return out;
  }

  /**
   * Gets one authored component source; native callers supply indices 0 through 2.
   *
   * @implemented
   * @param {number} index Native component index.
   * @returns {string} Stored source text.
   * @carbon
   */
  GetExpression(index)
  {
    return this["_expression" + "XYZ"[index]];
  }

  /**
   * Compiles a nonempty component source immediately and commits it on success.
   *
   * @adapted the existing JavaScript program replaces native parser bytecode.
   *   Empty input changes only stored source, retaining the compiled program.
   * @param {number} index Native component index, 0 through 2.
   * @param {string} expression Authored source text.
   * @returns {void}
   * @carbon
   */
  SetExpression(index, expression)
  {
    if (expression === "")
    {
      this["_expression" + "XYZ"[index]] = expression;
      return;
    }
    const program = CjsControllerExpressionProgram.Compile(expression, { emptyValue: 0 });
    if (!program.IsValid()) return;
    this._programs[index] = program;
    this._compiledSources[index] = expression;
    this["_expression" + "XYZ"[index]] = expression;
  }

  /**
   * Gets the authored x-component expression source.
   *
   * @implemented
   * @returns {string} The x-component expression source.
   * @carbon
   */
  GetExpressionX()
  {
    return this.GetExpression(0);
  }

  /**
   * Gets the authored y-component expression source.
   *
   * @implemented
   * @returns {string} The y-component expression source.
   * @carbon
   */
  GetExpressionY()
  {
    return this.GetExpression(1);
  }

  /**
   * Gets the authored z-component expression source.
   *
   * @implemented
   * @returns {string} The z-component expression source.
   * @carbon
   */
  GetExpressionZ()
  {
    return this.GetExpression(2);
  }

  /**
   * Sets the x-component source through the native indexed setter.
   *
   * @adapted compilation uses the existing JavaScript expression program.
   * @param {string} expression Authored source text.
   * @returns {void}
   * @carbon
   */
  SetExpressionX(expression)
  {
    this.SetExpression(0, expression);
  }

  /**
   * Sets the y-component source through the native indexed setter.
   *
   * @adapted compilation uses the existing JavaScript expression program.
   * @param {string} expression Authored source text.
   * @returns {void}
   * @carbon
   */
  SetExpressionY(expression)
  {
    this.SetExpression(1, expression);
  }

  /**
   * Sets the z-component source through the native indexed setter.
   *
   * @adapted compilation uses the existing JavaScript expression program.
   * @param {string} expression Authored source text.
   * @returns {void}
   * @carbon
   */
  SetExpressionZ(expression)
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
   * Carbon's GetInputValue( index, time ): the n-th input sampled at time.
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
    return this.inputs[index].GetValueAt(time);
  }

  /**
   * Gets this curve's per-instance random constant, which stays fixed until
   * ResetRandomConstant is called so `randomConstant` expressions are stable
   * over time; 0.21 while the expressionCurveFakeRandom setting is on (Tr2CurveVector3Expression.cpp:212-222). The
   * setting is held on TriPerlinCurve.
   *
   * @implemented
   * @returns {number} The random constant, in [0, 1).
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
   * Draws a new per-instance random constant in [0, 1).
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
   * Gets the curve expression terms offered to an editor for autocompletion.
   *
   * @adapted
   * @returns {object[]} A fresh copy of the term list; each term has a group, name, kind, description and, for
   *   functions that take arguments, parameters.
   */
  GetExpressionTermInfo()
  {
    return CjsControllerExpressionProgram.getCurveTermInfo();
  }

  /**
   * Compiles and evaluates an arbitrary expression against this curve's current arguments
   * (the time of the last sample and the inputs), changing nothing. An expression that does not parse, the empty one
   * included, throws the parse error, as the Python wrap raises Carbon's value-error result.
   *
   * @adapted JavaScript has no reference out-parameter: returns the value, passed through Number(), and throws the
   *   parse error for Carbon's BlueStdResult value error; the compile is given no externals, so the shared default
   *   functions and constants and any variable name parse.
   * @param {string} expression The expression source.
   * @returns {number} The result, NaN included.
   * @throws {CjsControllerExpressionCompileError} The parse error when the expression does not parse.
   */
  EvaluateExpression(expression)
  {
    const program = CjsControllerExpressionProgram.Compile(expression, { allowEmpty: false });
    return Number(program.Evaluate(this._Context(this._currentTime)));
  }

  /**
   * Compiles changed nonempty stored source through the native setters.
   * Adapted: SOF can hydrate backing members without Initialize on a warm object.
   * Compare against each last successful source; failed parsing and empty source
   * retain existing programs, including after failed initialization.
   * Invalid nonempty backing text is retried on later samples.
   */
  Compile()
  {
    for (let index = 0; index < 3; index++)
    {
      const expression = this.GetExpression(index);
      if (expression !== "" && (!this._programs[index] || this._compiledSources[index] !== expression))
      {
        this.SetExpression(index, expression);
      }
    }
  }

  /**
   * Builds the evaluation context for a sample, dividing the caller time by
   * timeScale, recording it as the current input time, and exposing it alongside
   * input1..input4 as expression variables.
   *
   * @param {number} time Time in seconds.
   * @returns {object} The context: the curve as curve and self, the scaled time, and the time and input1..input4
   *   variables.
   */
  GetContext(time)
  {
    // Carbon: m_arguments.m_time = float( time / m_timeScale ) (Tr2CurveVector3Expression.cpp:119).
    const scaledTime = Math.fround(time / this.timeScale);
    this._currentTime = scaledTime;
    return this._Context(scaledTime);
  }

  /**
   * Ours: the evaluation context at a scaled time, as Carbon's `m_arguments` holds it: the time and input1..input4.
   *
   * @param {number} scaledTime The time, already divided by timeScale.
   * @returns {object} The context: the curve as curve and self, the time, and the time and input1..input4 variables.
   */
  _Context(scaledTime)
  {
    return {
      curve: this,
      self: this,
      time: scaledTime,
      variables: {
        time: scaledTime,
        input1: this.input1,
        input2: this.input2,
        input3: this.input3,
        input4: this.input4
      }
    };
  }

  /**
   * Compiles as needed and writes the three evaluated components into the
   * caller-owned `out`, zeroing a fourth component when `out` is longer than 3.
   *
   * @param {number} time Time in seconds.
   * @param {vec3} out Receives the value.
   * @returns {vec3} out.
   */
  _sample(time, out)
  {
    this.Compile();
    const context = this.GetContext(time);
    out[0] = Tr2CurveVector3Expression._evaluate(this._programs[0], context);
    out[1] = Tr2CurveVector3Expression._evaluate(this._programs[1], context);
    out[2] = Tr2CurveVector3Expression._evaluate(this._programs[2], context);
    if (out.length > 3)
    {
      out[3] = 0;
    }
    return out;
  }

  /**
   * Evaluates one component program. A missing program gives 0, as Carbon skips it and keeps the zero component
   * (Tr2CurveVector3Expression.cpp:125-129); a NaN result is returned as NaN.
   *
   * @param {CjsControllerExpressionProgram|null} program The component program; only a valid program is stored.
   * @param {object} context The evaluation context.
   * @returns {number} The result, or 0 without a program.
   */
  static _evaluate(program, context)
  {
    return program === null ? 0 : Number(program.Evaluate(context));
  }
}

