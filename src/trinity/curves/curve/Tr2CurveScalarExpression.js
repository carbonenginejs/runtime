import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Curves/Tr2CurveScalarExpression.h
// Source: trinity/trinity/Curves/Tr2CurveScalarExpression.cpp
// Source: trinity/trinity/Curves/Tr2CurveScalarExpression_Blue.cpp
import { ITriScalarFunction, ITriFunction, IInitialize, BlueList } from "#blue";
import { meta, type } from "#schema";
import { CjsControllerExpressionProgram } from "../../controllers/expression/CjsControllerExpressionProgram.js";
import { TriPerlinCurve } from "./TriPerlinCurve.js";


/**
 * Scalar curve whose value is produced by a compiled expression evaluated at
 * time divided by timeScale, with input1..input4 and a stable per-instance
 * random constant available as terms.
 *
 * Native inheritance and Blue query exposure are declared separately below.
 * Existing JavaScript expression parsing, evaluation fallback, random generation
 * and floating-point arithmetic remain adaptations; no native differential parity
 * is claimed. Sampling retains the seconds overloads and returns numbers;
 * Be::Time overloads remain unimplemented. Programs are local state, not resources.
 */
@be.define({
  name: "Tr2CurveScalarExpression",
  // Tr2CurveScalarExpression.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ ITriScalarFunction, IInitialize ],
  // Tr2CurveScalarExpression_Blue.cpp:11-81, in Carbon's order.
  interfaces: [ ITriFunction, ITriScalarFunction, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "expression", be.PERSISTONLY, "_expression" ],
    [ be.PROP, "expression" ],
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
export class Tr2CurveScalarExpression extends ITriScalarFunction
{
  /** Authored narrow-string name. */
  @type.string
  name = "";

  /** Native PERSISTONLY expression storage; readers bypass the live setter.
   * Carbon: Tr2CurveScalarExpression::m_expression (trinity/trinity/Curves/Tr2CurveScalarExpression.h:45); MAP_ATTRIBUTE (trinity/trinity/Curves/Tr2CurveScalarExpression_Blue.cpp:22).
   */
  @type.expression
  @meta.ui({
    widget: "expression"
  })
  @meta.ui({
    widget: "expression"
  })
  _expression = "";

  /**
   * Live expression property, separate from persisted backing storage.
   *
   * @implemented
   * @returns {string} The expression source.
   */
  @type.expression
  get expression()
  {
    return this.GetExpression();
  }

  /**
   * @implemented
   * @param {string} value Source compiled immediately by the native setter.
   */
  set expression(value)
  {
    this.SetExpression(value);
  }

  /** Cached value after the last update. */
  @type.float32
  currentValue = 0;

  /**
   * Compiled JavaScript expression program; no held resource.
   *
   * @carbon
   */
  _program = null;

  /** Source of the last successful program; tracks uninitialized stored-member hydration. */
  _compiledSource = "";

  /** The last stored source Compile found does not compile, so a sample does not parse it again. */
  _failedSource = "";

  /**
   * The evaluation context GetValue refreshes, as Carbon's m_arguments holds the time and the four inputs; made once.
   * @type {{curve: Tr2CurveScalarExpression, self: Tr2CurveScalarExpression, time: number, variables: {time: number, input1: number, input2: number, input3: number, input4: number}}}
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

  /** Last scaled seconds value supplied to expression inputs. */
  _currentTime = 0;

  /**
   * Compiles nonempty persisted source through its setter after load.
   *
   * @adapted uses the existing JavaScript expression program.
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    if (this._expression !== "")
    {
      const expression = this._expression;
      this._expression = "";
      this.SetExpression(expression);
    }
    return true;
  }

  /**
   * Updates the cached scalar value.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @carbon
   */
  UpdateValue(time)
  {
    this.currentValue = this.GetValue(time);
  }

  /**
   * Updates and returns the scalar value.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} The new currentValue.
   * @carbon
   */
  Update(time)
  {
    this.currentValue = this.GetValue(time);
    return this.currentValue;
  }

  /**
   * Gets the scalar value at a time.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {number} The expression's value at that time.
   * @carbon
   */
  GetValueAt(time)
  {
    return this.GetValue(time);
  }

  /**
   * Scales expression time.
   *
   * @implemented
   * @param {number} scale The divisor applied to the time before evaluation.
   * @carbon
   */
  ScaleTime(scale)
  {
    this.timeScale = scale;
  }

  /**
   * Evaluates the expression.
   *
   * @adapted retains the JavaScript program and evaluation-result fallback; the kept context is refreshed with the
   *   scaled time and the four inputs, as Carbon fills m_arguments.
   * @param {number} time Time in seconds.
   * @returns {number} The result; 0 when there is no expression, it does not compile or it evaluates to NaN.
   */
  GetValue(time)
  {
    if (!this.expression)
    {
      return 0;
    }
    const program = this.Compile();
    if (!program || !program.IsValid())
    {
      return 0;
    }
    const scaledTime = time / this.timeScale;
    this._currentTime = scaledTime;

    const context = this._context;
    const variables = context.variables;
    context.time = scaledTime;
    variables.time = scaledTime;
    variables.input1 = this.input1;
    variables.input2 = this.input2;
    variables.input3 = this.input3;
    variables.input4 = this.input4;
    return Number(program.Evaluate(context)) || 0;
  }

  /**
   * Gets the authored expression.
   *
   * @implemented
   * @returns {string} The expression source.
   * @carbon
   */
  GetExpression()
  {
    return this._expression;
  }

  /**
   * Compiles nonempty source immediately and commits it only on success.
   * Empty source changes only the stored text, retaining the program.
   *
   * @adapted uses the existing JavaScript expression program.
   * @param {string} expression Authored source text.
   * @returns {void}
   * @carbon
   */
  SetExpression(expression)
  {
    if (expression === "")
    {
      this._expression = expression;
      return;
    }
    const program = CjsControllerExpressionProgram.Compile(expression, { emptyValue: 0 });
    if (!program.IsValid()) return;
    this._program = program;
    this._compiledSource = expression;
    this._expression = expression;
  }

  /**
   * Gets this curve's random constant, or 0.21 while the expressionCurveFakeRandom setting is on
   * (Tr2CurveScalarExpression.cpp:224-234); the setting is held on TriPerlinCurve.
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
   * Regenerates the random constant.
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
   * Gets expression terms exposed by this curve.
   *
   * @adapted returns the existing JavaScript expression-term records.
   * @returns {object[]} A fresh copy of the term list; each term has a group, name, kind, description and, for
   *   functions that take arguments, parameters.
   */
  GetExpressionTermInfo()
  {
    return CjsControllerExpressionProgram.getCurveTermInfo();
  }

  /**
   * Evaluates an arbitrary expression with this curve's context.
   *
   * @adapted retains the JavaScript compiler and zero-on-invalid result contract.
   * @param {string} expression The expression source.
   * @returns {number} The result; 0 when it does not compile or evaluates to NaN.
   */
  EvaluateExpression(expression)
  {
    const program = CjsControllerExpressionProgram.Compile(expression, {
      emptyValue: 0
    });
    if (!program.IsValid())
    {
      return 0;
    }
    return Number(program.Evaluate({
      curve: this,
      self: this
    })) || 0;
  }

  /**
   * Returns the cached program, compiling changed nonempty stored source.
   * Adapted: SOF can hydrate backing members without Initialize on a warm object.
   * Compare with the last successful source; failed compilation retains its program,
   * and empty source must preserve the native setter's retained-program behavior.
   * Invalid nonempty backing text is not compiled again on later samples, as the
   * same text fails the same way; the program it would have replaced is kept.
   *
   * @returns {CjsControllerExpressionProgram|null} The cached program, or null when none has compiled.
   */
  Compile()
  {
    const expression = this._expression;
    if (expression !== "" && expression !== this._failedSource && (!this._program || this._compiledSource !== expression))
    {
      this.SetExpression(expression);
      if (this._compiledSource !== expression) this._failedSource = expression;
    }
    return this._program;
  }
}

