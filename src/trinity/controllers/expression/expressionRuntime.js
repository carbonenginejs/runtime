import { BeClasses } from "#exposure/registry";
import { random as carbonRandom } from "#math/random";
// Source: parser/include/ccpparser.h (CcpParser::Parse, Program, Observer)
//
// The tokenizer and the AST evaluator, split out of
// CjsControllerExpressionProgram.js so that the parser and the program can each
// reach them without importing one another. Nothing here is a class: these are
// the bytecode VM's replacement, which is why there are so many of them - see
// that file's head comment for the constraint that forces an AST walk.
import { CjsControllerExpressionCompileError } from "./CjsControllerExpressionCompileError.js";

import { blue, CcpTime } from "#blue";
import { vec3 } from "#math/vec3";
import { perlin1DCarbon } from "#math/noise";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { TR2SHADERMODEL } from "#consts/graphics";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { ITr2ControllerOwner } from "../ITr2ControllerOwner.js";
import { Tr2ControllerExpression } from "./Tr2ControllerExpression.js";

/**
 * Carbon's BlueCastPtr on a controller's owner, the class asked of Blue by its
 * Carbon name, so the controllers do not import Eve. An unregistered class
 * throws: Carbon's cast target always exists.
 */
function CastOwner(owner, className)
{
  const registration = blue.classes.GetClassRegistration(className);
  if (!registration) throw new Error(`Controller expression: class ${className} is not registered with Blue`);
  return BeClasses.DynamicCast(owner, registration.type);
}

const SPEED_SCRATCH = vec3.create();

/**
 * Carbon IsAnimationPlaying (Tr2ControllerExpression.cpp:103-121): 1 while the
 * owner's named animation layer (the base layer for "") has animation time
 * remaining, else 0.
 *
 * @param {object|null} owner The controller's owner.
 * @param {string} layerName Layer name.
 * @returns {number} 1 or 0.
 */
function IsAnimationPlayingOf(owner, layerName)
{
  const spaceObject = CastOwner(owner, "EveSpaceObject2");
  if (!spaceObject) return 0;
  const animation = spaceObject.GetAnimationController();
  if (!animation) return 0;
  const name = String(layerName ?? "");
  const layer = animation.GetAnimationLayer(name === "" ? null : name);
  if (!layer) return 0;
  return layer.GetAnimationRemainingTime() > 0 ? 1 : 0;
}

/**
 * Carbon ShipSpeed (Controllers/Tr2ControllerExpression.cpp:142-160): the
 * controllerShipSpeed setting while overriding, else the owner's
 * world-velocity length, for a space object or a child container.
 *
 * @param {object|null} owner The controller's owner.
 * @returns {number} Speed in metres per second.
 */
function ShipSpeedOf(owner)
{
  if (Tr2ControllerExpression.controllerFunctionOverrideEnabled) return Tr2ControllerExpression.controllerShipSpeed;
  const spaceObject = CastOwner(owner, "EveSpaceObject2") ?? CastOwner(owner, "EveChildContainer");
  if (!spaceObject) return 0;
  vec3.set(SPEED_SCRATCH, 0, 0, 0);
  spaceObject.GetWorldVelocity(SPEED_SCRATCH);
  return vec3.length(SPEED_SCRATCH);
}

/**
 * Carbon ShaderQuality (Tr2ControllerExpression.cpp:162-177): the renderer's
 * shader model as 0 (low), 1 (high) or 2 (depth); any other model is 0.
 */
function ShaderQuality()
{
  switch (Tr2Renderer.GetShaderModel())
  {
    case TR2SHADERMODEL.TR2SM_3_0_HI: return 1;
    case TR2SHADERMODEL.TR2SM_3_0_DEPTH: return 2;
    default: return 0;
  }
}

/**
 * Carbon AnimationTime (Tr2ControllerExpression.cpp:73-86): the duration of
 * the owner's named animation, or 0.
 *
 * @param {object|null} owner The controller's owner.
 * @param {string} name Animation name.
 * @returns {number} Seconds.
 */
function AnimationTimeOf(owner, name)
{
  const spaceObject = CastOwner(owner, "EveSpaceObject2");
  if (!spaceObject) return 0;
  const animation = spaceObject.GetAnimationController();
  if (!animation) return 0;
  return animation.FindAnimationDurationByName(name);
}

/**
 * Carbon KillCount (Tr2ControllerExpression.cpp:123-130): the ship's kill
 * counter, or 0.
 *
 * @param {object|null} owner The controller's owner.
 * @returns {number}
 */
function KillCountOf(owner)
{
  const ship = CastOwner(owner, "EveShip2");
  return ship ? ship.GetKillCounterValue() : 0;
}

/**
 * Carbon BoundingSphereRadius (Tr2ControllerExpression.cpp:133-140): the
 * space object's radius, or 0.
 *
 * @param {object|null} owner The controller's owner.
 * @returns {number}
 */
function BoundingSphereRadiusOf(owner)
{
  const spaceObject = CastOwner(owner, "EveSpaceObject2");
  return spaceObject ? spaceObject.GetRadius() : 0;
}

/**
 * Carbon BoosterIntensity (Tr2ControllerExpression.cpp:204-212): the ship's
 * booster intensity, never negative; 0 for anything but a ship.
 *
 * @param {object|null} owner The controller's owner.
 * @returns {number}
 */
function BoosterIntensityOf(owner)
{
  const ship = CastOwner(owner, "EveShip2");
  if (!ship) return 0;
  const intensity = ship.GetBoosterIntensity();
  return intensity > 0 ? intensity : 0;
}

/**
 * Carbon ShipMaxSpeed (cpp:180-201): the controllerShipMaxSpeed setting while
 * overriding, else the ship's GetMaxSpeed, or a child or instance container's
 * GetOwnerMaxSpeed; 1 when unset or for anything else.
 */
function ShipMaxSpeedOf(owner)
{
  if (Tr2ControllerExpression.controllerFunctionOverrideEnabled) return Tr2ControllerExpression.controllerShipMaxSpeed;
  const ship = CastOwner(owner, "EveShip2");
  const container = ship ? null : (CastOwner(owner, "EveChildContainer") ?? CastOwner(owner, "EveChildInstanceContainer"));
  const speed = ship ? ship.GetMaxSpeed() : container ? container.GetOwnerMaxSpeed() : 0;
  return speed > 0 ? speed : 1;
}

export const BLOCKED_IDENTIFIERS = new Set(["__proto__", "prototype", "constructor", "Function", "eval", "process", "global", "globalThis", "window", "document", "this"]);
export const CONSTANTS = {
  true: 1,
  false: 0,
  pi: Math.PI,
  pi2: Math.PI * 2,
  _pi: Math.PI,
  _e: Math.E
};

/**
 * Splits an expression into positioned tokens and rejects unsupported
 * characters.
 *
 * @param {string} source The expression source.
 * @returns {object[]} The tokens, each with a type, value and position, ending with an eof token.
 */
export function Tokenize(source)
{
  const tokens = [];
  let i = 0;
  while (i < source.length)
  {
    const c = source[i];
    if (/\s/.test(c))
    {
      i++;
      continue;
    }
    if (IsDigit(c) || c === "." && IsDigit(source[i + 1]))
    {
      const start = i;
      i = ReadNumber(source, i);
      tokens.push({
        type: "number",
        value: Number(source.slice(start, i)),
        position: start
      });
      continue;
    }
    if (c === '"' || c === "'")
    {
      const start = i;
      const result = ReadString(source, i);
      i = result.end;
      tokens.push({
        type: "string",
        value: result.value,
        position: start
      });
      continue;
    }
    if (IsIdentifierStart(c))
    {
      const start = i;
      i++;
      while (IsIdentifierPart(source[i]))
      {
        i++;
      }
      tokens.push({
        type: "identifier",
        value: source.slice(start, i),
        position: start
      });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (two === "&&" || two === "||" || two === "<=" || two === ">=" || two === "==" || two === "!=")
    {
      tokens.push({
        type: "operator",
        value: two,
        position: i
      });
      i += 2;
      continue;
    }
    if ("+-*/%^<>()!,?:".includes(c))
    {
      tokens.push({
        type: "operator",
        value: c,
        position: i
      });
      i++;
      continue;
    }
    throw new CjsControllerExpressionCompileError({
      expression: source,
      reason: `Unexpected character '${c}'`,
      position: i
    });
  }
  tokens.push({
    type: "eof",
    value: "",
    position: source.length
  });
  return tokens;
}

/**
 * Finds the end of a decimal literal, leaving an incomplete exponent unconsumed.
 *
 * @param {string} source The expression source.
 * @param {number} index Where the literal starts.
 * @returns {number} The index just past the literal.
 */
export function ReadNumber(source, index)
{
  let i = index;
  while (IsDigit(source[i]))
  {
    i++;
  }
  if (source[i] === ".")
  {
    i++;
    while (IsDigit(source[i]))
    {
      i++;
    }
  }
  if (source[i] === "e" || source[i] === "E")
  {
    const exp = i;
    i++;
    if (source[i] === "+" || source[i] === "-")
    {
      i++;
    }
    const digits = i;
    while (IsDigit(source[i]))
    {
      i++;
    }
    if (digits === i)
    {
      return exp;
    }
  }
  return i;
}

/**
 * Decodes a quoted literal and its escapes, rejecting an unterminated string.
 *
 * @param {string} source The expression source.
 * @param {number} index The index of the opening quote.
 * @returns {{value: string, end: number}} The decoded text and the index just past the closing quote.
 */
export function ReadString(source, index)
{
  const quote = source[index];
  let value = "";
  let i = index + 1;
  while (i < source.length)
  {
    const c = source[i++];
    if (c === quote)
    {
      return {
        value,
        end: i
      };
    }
    if (c === "\\")
    {
      const n = source[i++];
      switch (n)
      {
        case "n":
          value += "\n";
          break;
        case "r":
          value += "\r";
          break;
        case "t":
          value += "\t";
          break;
        default:
          value += n;
          break;
      }
    }
    else
    {
      value += c;
    }
  }
  throw new CjsControllerExpressionCompileError({
    expression: source,
    reason: "Unterminated string",
    position: index
  });
}

/**
 * Evaluates an expression tree node against the supplied runtime context.
 *
 * @param {object} node The tree node.
 * @param {object} context The evaluation context.
 * @param {CjsControllerExpressionProgram} program The program being evaluated, for its source.
 * @returns {*} The node's value.
 */
export function EvaluateNode(node, context, program)
{
  switch (node.type)
  {
    case "literal":
      return node.value;
    case "identifier":
      return ResolveIdentifier(node.name, context);
    case "unary":
      return EvaluateUnary(node.operator, EvaluateNode(node.argument, context, program));
    case "binary":
      return EvaluateBinary(node.operator, node.left, node.right, context, program);
    case "conditional":
      return ToBoolean(EvaluateNode(node.condition, context, program)) ? EvaluateNode(node.consequent, context, program) : EvaluateNode(node.alternate, context, program);
    case "call":
      return EvaluateCall(node, context, program);
  }
}

/**
 * An operator's operand as Carbon's float registers hold it: booleans and missing values as numbers, and a non-finite
 * value kept as it is, where ToNumber gives its fallback.
 *
 * @param {*} value The operand.
 * @returns {number} The number.
 */
function OperandValue(value)
{
  return Number(NormalizeValue(value));
}

/**
 * Applies numeric signs or logical negation using expression coercion rules. Minus negates the operand as it is, as
 * Carbon's FLOAT_NEG does (parser/src/program.cpp:152-156), and plus is the operand (parser.y:57-60), so a non-finite
 * operand keeps its value.
 *
 * @param {string} operator The operator: !, - or +.
 * @param {*} value The operand.
 * @returns {number} The result; 0 for an unknown operator.
 */
export function EvaluateUnary(operator, value)
{
  switch (operator)
  {
    case "!":
      return ToBoolean(value) ? 0 : 1;
    case "-":
      return -OperandValue(value);
    case "+":
      return OperandValue(value);
    default:
      return 0;
  }
}

/**
 * Evaluates binary operations with short-circuit logic and zero-divisor
 * handling. The arithmetic and the ordering comparisons take their operands as
 * they are, as Carbon's float ops (parser/src/program.cpp:68-137), so a
 * non-finite operand keeps its value: it is never read as 0.
 *
 * @param {string} operator The operator.
 * @param {object} leftNode The left operand's tree node.
 * @param {object} rightNode The right operand's tree node.
 * @param {object} context The evaluation context.
 * @param {CjsControllerExpressionProgram} program The program being evaluated.
 * @returns {number} The result; comparisons and logic give 1 or 0, and division or modulo by zero gives 0.
 */
export function EvaluateBinary(operator, leftNode, rightNode, context, program)
{
  if (operator === "&&")
  {
    return ToBoolean(EvaluateNode(leftNode, context, program)) && ToBoolean(EvaluateNode(rightNode, context, program)) ? 1 : 0;
  }
  if (operator === "||")
  {
    return ToBoolean(EvaluateNode(leftNode, context, program)) || ToBoolean(EvaluateNode(rightNode, context, program)) ? 1 : 0;
  }
  const left = EvaluateNode(leftNode, context, program);
  const right = EvaluateNode(rightNode, context, program);
  switch (operator)
  {
    case "+":
      // FLOAT_ADD (program.cpp:96-102).
      return OperandValue(left) + OperandValue(right);
    case "-":
      // FLOAT_SUB (program.cpp:103-109).
      return OperandValue(left) - OperandValue(right);
    case "*":
      // FLOAT_MUL (program.cpp:110-116).
      return OperandValue(left) * OperandValue(right);
    case "/":
    {
      // FLOAT_DIV (program.cpp:117-123).
      const divisor = OperandValue(right);
      return divisor === 0 ? 0 : OperandValue(left) / divisor;
    }
    case "%":
    {
      // FLOAT_MOD (program.cpp:124-130): fmod, which % matches.
      const divisor = OperandValue(right);
      return divisor === 0 ? 0 : OperandValue(left) % divisor;
    }
    case "^":
    {
      // FLOAT_EXP (program.cpp:131-137): C's pow gives 1 for a base of 1 whatever the exponent, and for a base of -1
      // with an infinite exponent, where Math.pow gives NaN.
      const base = OperandValue(left), exponent = OperandValue(right);
      if (base === 1 || (base === -1 && (exponent === Infinity || exponent === -Infinity))) return 1;
      return Math.pow(base, exponent);
    }
    case "<":
      // FLOAT_LT (program.cpp:89-95).
      return OperandValue(left) < OperandValue(right) ? 1 : 0;
    case "<=":
      // FLOAT_LE (program.cpp:75-81).
      return OperandValue(left) <= OperandValue(right) ? 1 : 0;
    case ">":
      // FLOAT_GT (program.cpp:82-88).
      return OperandValue(left) > OperandValue(right) ? 1 : 0;
    case ">=":
      // FLOAT_GE (program.cpp:68-74).
      return OperandValue(left) >= OperandValue(right) ? 1 : 0;
    case "==":
      // Carbon's CcpParser numeric/string coercion is closer to loose JS here.
      // deno-lint-ignore eqeqeq
      return left == right ? 1 : 0;
    case "!=":
      // deno-lint-ignore eqeqeq
      return left != right ? 1 : 0;
    default:
      return 0;
  }
}

/**
 * The most arguments EvaluateCall passes to a function as separate parameters; a call with more goes through
 * Function.apply over the node's kept applyValues array.
 */
export const FIXED_ARGUMENT_COUNT = 6;

/**
 * Evaluates call arguments into the node's kept value array and invokes the function the compile resolved,
 * rejecting a node that has none.
 *
 * The parser resolves each call node's function once and gives it a value array sized to its argument count
 * (CjsControllerExpressionParser.ParseCall), as Carbon's program runs in a temp arena sized at compile
 * (Tr2ControllerExpression.cpp:543-556). A variadic built-in (VARIADIC_FUNCTIONS) receives the value array and its
 * count; any other function receives the context and each value as a parameter.
 *
 * @param {object} node The call node, with its name, argument nodes, resolved function and value arrays.
 * @param {object} context The evaluation context, passed to the function first.
 * @param {CjsControllerExpressionProgram} program The program being evaluated, for its source.
 * @returns {*} The function's result.
 */
export function EvaluateCall(node, context, program)
{
  // The parser refuses a function it cannot resolve, so every call node holds one.
  const fn = node.fn;
  const args = node.args;
  const values = node.values;
  const count = args.length;
  for (let i = 0; i < count; i++)
  {
    values[i] = EvaluateNode(args[i], context, program);
  }

  if (node.variadic)
  {
    return fn(context, values, count);
  }
  switch (count)
  {
    case 0:
      return fn(context);
    case 1:
      return fn(context, values[0]);
    case 2:
      return fn(context, values[0], values[1]);
    case 3:
      return fn(context, values[0], values[1], values[2]);
    case 4:
      return fn(context, values[0], values[1], values[2], values[3]);
    case 5:
      return fn(context, values[0], values[1], values[2], values[3], values[4]);
    case 6:
      return fn(context, values[0], values[1], values[2], values[3], values[4], values[5]);
    default:
    {
      const applyValues = node.applyValues;
      applyValues[0] = context;
      for (let i = 0; i < count; i++)
      {
        applyValues[i + 1] = values[i];
      }
      return fn.apply(undefined, applyValues);
    }
  }
}

/**
 * Resolves supplied variables, controller values, or context properties, defaulting to zero. An identifier that
 * names one of CONSTANTS never reaches here: the parser folds it into a literal node, as this resolved CONSTANTS
 * before anything else.
 *
 * @param {string} name The identifier.
 * @param {object} context The evaluation context.
 * @returns {*} The identifier's value, or 0.
 */
export function ResolveIdentifier(name, context)
{
  const variables = context.variables;
  if (variables)
  {
    if (variables instanceof Map && variables.has(name))
    {
      return NormalizeValue(variables.get(name));
    }
    if (!(variables instanceof Map) && Object.prototype.hasOwnProperty.call(variables, name))
    {
      return NormalizeValue(variables[name]);
    }
  }
  // ITr2Controller.h:73: every action controller exposes this optional-valued getter.
  const value = context.controller ? context.controller.GetFloatVariableByName(name) : undefined;
  if (value !== undefined)
  {
    return value;
  }
  if (Object.prototype.hasOwnProperty.call(context, name))
  {
    return NormalizeValue(context[name]);
  }
  return 0;
}

/**
 * Resolves a function override before consulting the built-in function table. With `options.externals`, as
 * Carbon's CcpParser::Externals (parser/include/externals.h:14-90), its functions are the only ones.
 *
 * @param {string} name The function's name.
 * @param {object} options The program options, with optional externals and functions.
 * @returns {Function|null} The function, or null.
 */
export function GetFunction(name, options)
{
  if (options.externals) return options.externals.functions[name] ?? null;
  if (options.functions && options.functions[name])
  {
    return options.functions[name];
  }
  return DEFAULT_FUNCTIONS[name] || null;
}

/**
 * Checks whether a function is declared safe for constant evaluation.
 *
 * @param {string} name The function's name.
 * @param {object} options The program options, with optional externals, functions and pureFunctions.
 * @returns {boolean} Whether the function is pure.
 */
export function IsFunctionPure(name, options)
{
  if (options.externals || (options.functions && options.functions[name]))
  {
    const pureFunctions = options.pureFunctions;
    return pureFunctions instanceof Set ? pureFunctions.has(name) : Array.isArray(pureFunctions) && pureFunctions.includes(name);
  }
  return PURE_DEFAULT_FUNCTIONS.has(name);
}
export const PURE_DEFAULT_FUNCTIONS = new Set(["abs", "min", "max", "floor", "ceil", "round", "sqrt", "pow", "sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh", "log2", "log10", "log", "ln", "exp", "sign", "rint", "sum", "avg", "clamp", "radians", "mod", "lerp"]);

/**
 * The built-in min, Carbon's minv (parser/src/stdfunctions.cpp:15-21): from the first argument, each later one replaces
 * the result only when it is smaller, as std::min( r, arg ). A NaN therefore wins only as the first argument, and of
 * equal values the earlier stays. Infinity for no arguments, which Carbon's parser does not accept.
 *
 * @param {object} _ctx The evaluation context; unused.
 * @param {Array} values The call's kept argument values.
 * @param {number} count How many of the values are this call's.
 * @returns {number} The smallest value.
 */
function MinOf(_ctx, values, count)
{
  if (count === 0) return Infinity;
  let result = OperandValue(values[0]);
  for (let i = 1; i < count; i++)
  {
    const value = OperandValue(values[i]);
    if (value < result) result = value;
  }
  return result;
}

/**
 * The built-in max, Carbon's maxv (parser/src/stdfunctions.cpp:23-29): from the first argument, each later one replaces
 * the result only when it is larger, as std::max( r, arg ). A NaN therefore wins only as the first argument, and of
 * equal values the earlier stays. -Infinity for no arguments, which Carbon's parser does not accept.
 *
 * @param {object} _ctx The evaluation context; unused.
 * @param {Array} values The call's kept argument values.
 * @param {number} count How many of the values are this call's.
 * @returns {number} The largest value.
 */
function MaxOf(_ctx, values, count)
{
  if (count === 0) return -Infinity;
  let result = OperandValue(values[0]);
  for (let i = 1; i < count; i++)
  {
    const value = OperandValue(values[i]);
    if (result < value) result = value;
  }
  return result;
}

/**
 * The built-in sum of the coerced arguments.
 *
 * @param {object} _ctx The evaluation context; unused.
 * @param {Array} values The call's kept argument values.
 * @param {number} count How many of the values are this call's.
 * @returns {number} The sum.
 */
function SumOf(_ctx, values, count)
{
  return SumValues(values, count);
}

/**
 * The built-in avg: the mean of the coerced arguments, 0 for none.
 *
 * @param {object} _ctx The evaluation context; unused.
 * @param {Array} values The call's kept argument values.
 * @param {number} count How many of the values are this call's.
 * @returns {number} The mean.
 */
function AvgOf(_ctx, values, count)
{
  return count ? SumValues(values, count) / count : 0;
}

/**
 * The variadic built-ins. EvaluateCall gives each (context, values, count) from the call node's kept value array, so
 * a call builds no rest array; every other function takes its arguments as parameters.
 */
export const VARIADIC_FUNCTIONS = new Set([MinOf, MaxOf, SumOf, AvgOf]);

export const DEFAULT_FUNCTIONS = {
  abs: (_ctx, x) => Math.abs(ToNumber(x)),
  min: MinOf,
  max: MaxOf,
  floor: (_ctx, x) => Math.floor(ToNumber(x)),
  ceil: (_ctx, x) => Math.ceil(ToNumber(x)),
  round: (_ctx, x) => Math.round(ToNumber(x)),
  sqrt: (_ctx, x) => Math.sqrt(Math.max(0, ToNumber(x))),
  pow: (_ctx, x, y) => Math.pow(ToNumber(x), ToNumber(y)),
  sin: (_ctx, x) => Math.sin(ToNumber(x)),
  cos: (_ctx, x) => Math.cos(ToNumber(x)),
  tan: (_ctx, x) => Math.tan(ToNumber(x)),
  asin: (_ctx, x) => Math.asin(ToNumber(x)),
  acos: (_ctx, x) => Math.acos(ToNumber(x)),
  atan: (_ctx, x) => Math.atan(ToNumber(x)),
  sinh: (_ctx, x) => Math.sinh(ToNumber(x)),
  cosh: (_ctx, x) => Math.cosh(ToNumber(x)),
  tanh: (_ctx, x) => Math.tanh(ToNumber(x)),
  asinh: (_ctx, x) => Math.asinh(ToNumber(x)),
  acosh: (_ctx, x) => Math.acosh(ToNumber(x)),
  atanh: (_ctx, x) => Math.atanh(ToNumber(x)),
  log2: (_ctx, x) => Math.log2(ToNumber(x)),
  log10: (_ctx, x) => Math.log10(ToNumber(x)),
  log: (_ctx, x) => Math.log(ToNumber(x)),
  ln: (_ctx, x) => Math.log(ToNumber(x)),
  exp: (_ctx, x) => Math.exp(ToNumber(x)),
  sign: (_ctx, x) =>
  {
    const value = ToNumber(x);
    return value > 0 ? 1 : value < 0 ? -1 : 0;
  },
  rint: (_ctx, x) => RoundHalfToEven(ToNumber(x)),
  sum: SumOf,
  avg: AvgOf,
  clamp: (_ctx, x, min, max) => Math.min(ToNumber(max), Math.max(ToNumber(min), ToNumber(x))),
  radians: (_ctx, x) => ToNumber(x) * Math.PI / 180,
  mod: (_ctx, x, y) => ToNumber(y) === 0 ? 0 : ToNumber(x) % ToNumber(y),
  lerp: (_ctx, a, b, x) => ToNumber(a) * (1 - ToNumber(x)) + ToNumber(b) * ToNumber(x),
  random: (_ctx, min = 0, max = 1) => ToNumber(min) + carbonRandom.triFloatRandom01() * (ToNumber(max) - ToNumber(min)),
  Random: (_ctx, min = 0, max = 1) => RandomInteger(min, max),
  randomConstant: (ctx, min = 0, max = 1) => ToNumber(min) + GetRandomConstant(ctx) * (ToNumber(max) - ToNumber(min)),
  randconst: (ctx, min = 0, max = 1) => DEFAULT_FUNCTIONS.randomConstant(ctx, min, max),
  randhash: (_ctx, min = 0, max = 1, value = 0) => ToNumber(min) + Hash01(ToNumber(value)) * (ToNumber(max) - ToNumber(min)),
  // Carbon Noise / Fractal (Tr2CurveScalarExpression.cpp:19-28): smooth 1D Perlin
  // noise remapped from [-1, 1] to [0, 1], offset by the curve's random constant.
  noise: (ctx, x) => (perlin1DCarbon(ToNumber(x) + GetRandomConstant(ctx), 1, 1, 1) + 1) / 2,
  fractal: (ctx, x, alpha, beta, n) =>
    (perlin1DCarbon(ToNumber(x) + GetRandomConstant(ctx), ToNumber(alpha), ToNumber(beta), Math.trunc(ToNumber(n) + 0.5)) + 1) / 2,
  input: (ctx, index) => GetInputValue(ctx, index),
  inputAt: (ctx, index, time) => GetInputValue__Time(ctx, index, time),
  // Tr2ControllerExpression.cpp:31-34; action contexts separately supply elapsed stateTime.
  StateTime: ctx => ctx.stateMachine ? ctx.stateMachine.GetStateRunTime() : ToNumber(ctx.stateTime),
  CurveSetTime: (ctx, name) => GetCurveSetTime(ctx, name),
  AnimationTime: (ctx, name) => AnimationTimeOf(ctx.owner, name),
  IsAnimationPlaying: (ctx, name) => IsAnimationPlayingOf(ctx.owner, name),
  GetExternalControllerVariable: (ctx, name, fallback = 0) => GetExternalControllerVariable(ctx, name, fallback),
  ShipSpeed: ctx => ShipSpeedOf(ctx.owner),
  ShipMaxSpeed: ctx => ShipMaxSpeedOf(ctx.owner),
  ShipBoosterIntensity: ctx => BoosterIntensityOf(ctx.owner),
  KillCount: ctx => KillCountOf(ctx.owner),
  BoundingSphereRadius: ctx => BoundingSphereRadiusOf(ctx.owner),
  ShaderQuality: () => ShaderQuality(),
  IsWeekend: ctx => GetServerDatePart(ctx, "dayOfWeek") % 6 === 0 ? 1 : 0,
  ServerYear: ctx => GetServerDatePart(ctx, "year"),
  ServerMonth: ctx => GetServerDatePart(ctx, "month"),
  ServerDay: ctx => GetServerDatePart(ctx, "day"),
  ServerDayOfWeek: ctx => GetServerDatePart(ctx, "dayOfWeek"),
  ServerHour: ctx => GetServerDatePart(ctx, "hour"),
  ServerMinute: ctx => GetServerDatePart(ctx, "minute"),
  ServerSecond: ctx => GetServerDatePart(ctx, "second"),
  ServerTimePhase: (ctx, period) => GetServerTimePhase(ctx, period),
  ServerTimeGreaterThan: (ctx, year, month, day, hour, minute, second) => ServerTimeComparison(ctx, year, month, day, hour, minute, second, 1),
  ServerTimeLessThanOrEqual: (ctx, year, month, day, hour, minute, second) => ServerTimeComparison(ctx, year, month, day, hour, minute, second, -1),
  ServerTimeEqual: (ctx, year, month, day, hour, minute, second) => ServerTimeComparison(ctx, year, month, day, hour, minute, second, 0),
  DaysSinceServerTime: (ctx, year, month, day) => DaysSinceServerTime(ctx, year, month, day)
};

/**
 * Reads the expression source's stored random value, defaulting to zero.
 *
 * @param {object} context The evaluation context; its curve, self or expression supplies the constant.
 * @returns {number} The random constant, or 0.
 */
export function GetRandomConstant(context)
{
  const source = context.curve ?? context.self ?? context.expression;
  // Tr2CurveScalarExpression.cpp:19-33 requires the supplied curve method.
  // A standalone evaluator context without a curve retains its zero offset.
  return source ? source.GetRandomConstant() : 0;
}

/**
 * Reads the supplied curve's required input method (Tr2CurveScalarExpression.cpp:59-68).
 *
 * @param {object} context The evaluation context.
 * @param {number} index The input index; rounded.
 * @returns {number} The input's value.
 */
export function GetInputValue(context, index)
{
  const source = context.curve ?? context.self ?? context.expression;
  return source ? source.GetInputValue(RoundInputIndex(index)) : ReadInputDirect(context, index, context.time);
}

/**
 * Reads a curve input at the requested time (Tr2CurveScalarExpression.cpp:65-68).
 *
 * @param {object} context The evaluation context.
 * @param {number} index The input index; rounded.
 * @param {number} time The time the input is sampled at.
 * @returns {number} The input's value.
 */
export function GetInputValue__Time(context, index, time)
{
  const source = context.curve ?? context.self ?? context.expression;
  return source ? source.GetInputValue__Time(RoundInputIndex(index), time) : ReadInputDirect(context, index, time);
}

/**
 * Samples explicit standalone-evaluator inputs with Carbon's bounds check and
 * required scalar-function method (Tr2CurveScalarExpression.cpp:204-222).
 */
function ReadInputDirect(context, index, time)
{
  const inputs = context.inputs;
  const inputIndex = RoundInputIndex(index);
  if (!Array.isArray(inputs) || inputIndex < 0 || inputIndex >= inputs.length) return 0;
  return inputs[inputIndex].GetValueAt(ToNumber(time));
}

/**
 * Converts an input index by adding one half and truncating toward zero.
 *
 * @param {number} index The input index.
 * @returns {number} The rounded index.
 */
export function RoundInputIndex(index)
{
  return Math.trunc(ToNumber(index) + 0.5);
}

/**
 * Casts the owner to Carbon's curve-set contract, then queries its duration;
 * 0 when the owner is not one.
 * Source: trinity/trinity/Controllers/Tr2ControllerExpression.cpp:36-54
 *
 * @param {object} context The evaluation context; its owner is cast.
 * @param {string} name The curve set's name, or curveSet/range for a range.
 * @returns {number} The curve set's or range's duration, or 0.
 */
export function GetCurveSetTime(context, name)
{
  const owner = BeClasses.DynamicCast(context.owner, ITr2CurveSetOwner);
  if (owner)
  {
    if (typeof name === "string" && name.includes("/"))
    {
      const parts = name.split("/");
      return owner.GetRangeDuration(parts[0], parts.slice(1).join("/"));
    }
    return owner.GetCurveSetDuration(name);
  }
  return 0;
}

/**
 * Reads an explicit context map or the native controller-owner contract.
 * Source: trinity/trinity/Controllers/Tr2ControllerExpression.cpp:56-71
 * Adapted: value-or-null replaces the native bool plus output parameter.
 *
 * @param {object} context The evaluation context.
 * @param {string} name The variable's name.
 * @param {number} fallback The value returned when the variable is not found.
 * @returns {number} The variable's value, or the fallback.
 */
export function GetExternalControllerVariable(context, name, fallback)
{
  if (HasProperty(context, "externalControllerVariables") && context.externalControllerVariables && typeof context.externalControllerVariables === "object" && Object.prototype.hasOwnProperty.call(context.externalControllerVariables, String(name)))
  {
    return ToNumber(context.externalControllerVariables[String(name)]);
  }
  const owner = BeClasses.DynamicCast(context.owner, ITr2ControllerOwner);
  if (owner)
  {
    const value = owner.GetControllerValueByName(name);
    return value === undefined || value === null ? ToNumber(fallback) : value;
  }
  return ToNumber(fallback);
}

/**
 * Adds a random integer offset below the truncated positive span to the supplied
 * minimum.
 *
 * @param {number} min The minimum.
 * @param {number} max The maximum.
 * @returns {number} The minimum plus a random integer below the span; the minimum when the span is not positive.
 */
export function RandomInteger(min, max)
{
  const minValue = ToNumber(min);
  const span = Math.trunc(ToNumber(max) - minValue);
  if (span <= 0)
  {
    return minValue;
  }
  return minValue + (carbonRandom.crtRand() % span);
}

/**
 * The server time Carbon's terms read (Tr2ControllerExpression.cpp:241-255,
 * :368-376): the controllerServerTime setting while overriding, else the
 * frame time.
 *
 * @returns {number} Blue ticks on the runtime epoch.
 */
export function GetServerTime()
{
  if (Tr2ControllerExpression.controllerFunctionOverrideEnabled) return Tr2ControllerExpression.controllerServerTime;
  return blue.os.GetCurrentFrameTime();
}

/**
 * The server time's UTC parts, as GetServerDate last derived them, and the server time they were derived from.
 * @type {{time: number, year: number, month: number, day: number, dayOfWeek: number, hour: number, minute: number, second: number}}
 */
const SERVER_DATE = { time: NaN, year: 0, month: 0, day: 0, dayOfWeek: 0, hour: 0, minute: 0, second: 0 };

/** The one Date GetServerDate sets, so deriving the parts allocates nothing. */
const SERVER_DATE_SCRATCH = new Date(0);

/**
 * The server time broken into UTC parts, derived once per distinct server time and reused by every server-date term.
 *
 * @returns {{time: number, year: number, month: number, day: number, dayOfWeek: number, hour: number, minute: number, second: number}}
 *   The kept parts record; read it, do not keep or change it.
 */
export function GetServerDate()
{
  const time = GetServerTime();
  if (time !== SERVER_DATE.time)
  {
    SERVER_DATE_SCRATCH.setTime(CcpTime.BLUE_EPOCH_UNIX_MS + CcpTime.timeAsDouble(time) * 1000);
    SERVER_DATE.time = time;
    SERVER_DATE.year = SERVER_DATE_SCRATCH.getUTCFullYear();
    SERVER_DATE.month = SERVER_DATE_SCRATCH.getUTCMonth() + 1;
    SERVER_DATE.day = SERVER_DATE_SCRATCH.getUTCDate();
    SERVER_DATE.dayOfWeek = SERVER_DATE_SCRATCH.getUTCDay();
    SERVER_DATE.hour = SERVER_DATE_SCRATCH.getUTCHours();
    SERVER_DATE.minute = SERVER_DATE_SCRATCH.getUTCMinutes();
    SERVER_DATE.second = SERVER_DATE_SCRATCH.getUTCSeconds();
  }
  return SERVER_DATE;
}

/**
 * Carbon GetServerYear .. GetServerSecond and GetServerDayOfWeek
 * (Tr2ControllerExpression.cpp:241-292): the server time broken into UTC
 * parts, as the Windows build's FileTimeToSystemTime does (the non-Windows
 * build uses localtime, cpp:294-307).
 *
 * @adapted a JavaScript Date allocates: the parts are derived once per distinct server time (GetServerDate) and read
 *   from that record.
 * @param {object} _context Evaluation context (unused).
 * @param {string} part year, month, day, dayOfWeek, hour, minute or second.
 * @returns {number}
 */
export function GetServerDatePart(_context, part)
{
  const date = GetServerDate();
  switch (part)
  {
    case "year":
      return date.year;
    case "month":
      return date.month;
    case "day":
      return date.day;
    case "dayOfWeek":
      return date.dayOfWeek;
    case "hour":
      return date.hour;
    case "minute":
      return date.minute;
    case "second":
      return date.second;
  }
}

/**
 * Carbon TimePhase (Tr2ControllerExpression.cpp:357-377): the absolute server
 * time (FILETIME ticks) modulo the period, in seconds; 0 for a zero period.
 *
 * @param {object} _context Evaluation context (unused).
 * @param {number} period Seconds.
 * @returns {number}
 */
export function GetServerTimePhase(_context, period)
{
  let ticks = BigInt(CcpTime.timeFromDouble(ToNumber(period)));
  if (ticks === 0n) return 0;
  if (ticks < 0n) ticks = -ticks;
  return CcpTime.timeAsDouble(Number(CcpTime.timeToFileTime(GetServerTime()) % ticks));
}

/**
 * One step of ServerTimeComparison: compares one server date part with its expected value.
 *
 * @param {number} part The server date part.
 * @param {*} value The expected value; -1 matches any.
 * @param {number} mode 1 for greater than, -1 for less than or equal, 0 for equal.
 * @returns {number} 1 or 0 when this part decides the comparison, -1 to go on to the next part.
 */
function CompareServerTimePart(part, value, mode)
{
  const expected = ToNumber(value, -1);
  if (expected === -1)
  {
    return -1;
  }
  if (mode === 0)
  {
    return part !== expected ? 0 : -1;
  }
  if (part > expected)
  {
    return mode === 1 ? 1 : 0;
  }
  if (part < expected)
  {
    return mode === -1 ? 1 : 0;
  }
  return -1;
}

/**
 * Carbon ServerTimeComparisonHelper (Tr2ControllerExpression.cpp:383-418): compares the server date's parts with
 * the six values in order, treating minus one as a wildcard and equality as success.
 *
 * @param {object} context The evaluation context; unused.
 * @param {number} year The year to compare against; -1 matches any.
 * @param {number} month The month; -1 matches any.
 * @param {number} day The day; -1 matches any.
 * @param {number} hour The hour; -1 matches any.
 * @param {number} minute The minute; -1 matches any.
 * @param {number} second The second; -1 matches any.
 * @param {number} mode 1 for greater than, -1 for less than or equal, 0 for equal.
 * @returns {number} 1 when the comparison holds, otherwise 0.
 */
export function ServerTimeComparison(context, year, month, day, hour, minute, second, mode)
{
  const date = GetServerDate();
  let decided = CompareServerTimePart(date.year, year, mode);
  if (decided === -1) decided = CompareServerTimePart(date.month, month, mode);
  if (decided === -1) decided = CompareServerTimePart(date.day, day, mode);
  if (decided === -1) decided = CompareServerTimePart(date.hour, hour, mode);
  if (decided === -1) decided = CompareServerTimePart(date.minute, minute, mode);
  if (decided === -1) decided = CompareServerTimePart(date.second, second, mode);
  return decided === -1 ? 1 : decided;
}

/**
 * Computes a calendar-day difference using current components for wildcards and
 * returns Number.MIN_VALUE for invalid dates.
 *
 * @param {object} context The evaluation context.
 * @param {number} year The year; -1 takes the current one.
 * @param {number} month The month; -1 takes the current one.
 * @param {number} day The day; -1 takes the current one.
 * @returns {number} The days from that date to the server date, or Number.MIN_VALUE.
 */
export function DaysSinceServerTime(context, year, month, day)
{
  const currentYear = GetServerDatePart(context, "year");
  const currentMonth = GetServerDatePart(context, "month");
  const currentDay = GetServerDatePart(context, "day");
  const targetYear = ToNumber(year, -1) === -1 ? currentYear : ToNumber(year);
  const targetMonth = ToNumber(month, -1) === -1 ? currentMonth : ToNumber(month);
  const targetDay = ToNumber(day, -1) === -1 ? currentDay : ToNumber(day);
  const target = Date.UTC(targetYear, targetMonth, targetDay);
  const current = Date.UTC(currentYear, currentMonth, currentDay);
  if (!Number.isFinite(target) || !Number.isFinite(current))
  {
    return Number.MIN_VALUE;
  }
  return (current - target) / (60 * 60 * 24 * 1000);
}

/**
 * Rounds to the nearest integer, choosing the even integer for exact ties.
 *
 * @param {number} value The value.
 * @returns {number} The rounded value.
 */
export function RoundHalfToEven(value)
{
  const floor = Math.floor(value);
  const diff = value - floor;
  if (diff < 0.5)
  {
    return floor;
  }
  if (diff > 0.5)
  {
    return floor + 1;
  }
  return floor % 2 === 0 ? floor : floor + 1;
}

/**
 * Adds the first count values after applying the expression evaluator's numeric coercion.
 *
 * @param {Array} values The values.
 * @param {number} count How many of the values to add.
 * @returns {number} The sum.
 */
export function SumValues(values, count)
{
  let total = 0;
  for (let i = 0; i < count; i++)
  {
    total += ToNumber(values[i]);
  }
  return total;
}

/**
 * Maps a numeric input deterministically into the interval from zero inclusive
 * to one exclusive.
 *
 * @param {number} value The input.
 * @returns {number} The hash, in [0, 1).
 */
export function Hash01(value)
{
  const x = Math.sin(value * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Converts booleans and missing values to expression numbers while preserving
 * other values.
 *
 * @param {*} value The value.
 * @returns {*} 1 for true, 0 for false, null or undefined, otherwise the value.
 */
export function NormalizeValue(value)
{
  if (value === true)
  {
    return 1;
  }
  if (value === false)
  {
    return 0;
  }
  if (value === undefined || value === null)
  {
    return 0;
  }
  return value;
}

/**
 * Coerces an expression value to a finite number or returns the supplied
 * fallback.
 *
 * @param {*} value The value.
 * @param {number} [fallback] The value returned when the conversion is not finite.
 * @returns {number} The finite number, or the fallback.
 */
export function ToNumber(value, fallback = 0)
{
  value = NormalizeValue(value);

  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/**
 * Uppercases the first character while preserving the rest of the string.
 *
 * @param {string} value The string.
 * @returns {string} The string with its first character upper-cased.
 */
export function Capitalize(value)
{
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Treats nonempty strings and nonzero coerced numbers as true.
 *
 * @param {*} value The value.
 * @returns {boolean} The truth value.
 */
export function ToBoolean(value)
{
  if (typeof value === "string")
  {
    return value.length > 0;
  }
  return ToNumber(value) !== 0;
}

/**
 * Recognizes an ASCII decimal digit.
 *
 * @param {string|undefined} c The character.
 * @returns {boolean} Whether it is a digit.
 */
export function IsDigit(c)
{
  return !!c && c >= "0" && c <= "9";
}

/**
 * Recognizes an ASCII letter or underscore that can begin an identifier.
 *
 * @param {string|undefined} c The character.
 * @returns {boolean} Whether it can begin an identifier.
 */
export function IsIdentifierStart(c)
{
  return !!c && /[A-Za-z_]/.test(c);
}

/**
 * Recognizes an ASCII letter, digit, or underscore within an identifier.
 *
 * @param {string|undefined} c The character.
 * @returns {boolean} Whether it can continue an identifier.
 */
export function IsIdentifierPart(c)
{
  return !!c && /[A-Za-z0-9_]/.test(c);
}

/**
 * Checks for an own or inherited property on a non-null object.
 *
 * @param {*} value The value.
 * @param {string} key The property's name.
 * @returns {boolean} Whether the value is an object with the property.
 */
export function HasProperty(value, key)
{
  return !!value && typeof value === "object" && key in value;
}

/**
 * Checks whether an object's own or inherited property is callable.
 *
 * @param {*} value The value.
 * @param {string} key The property's name.
 * @returns {boolean} Whether the property holds a function.
 */
export function HasFunction(value, key)
{
  return HasProperty(value, key) && typeof value[key] === "function";
}
