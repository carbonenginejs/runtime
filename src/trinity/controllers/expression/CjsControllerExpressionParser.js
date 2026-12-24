// Source: parser/include/ccpparser.h (CcpParser::Parse)
import { CjsControllerExpressionCompileError } from "./CjsControllerExpressionCompileError.js";
import { BLOCKED_IDENTIFIERS, CONSTANTS, FIXED_ARGUMENT_COUNT, GetFunction, Tokenize, VARIADIC_FUNCTIONS } from "./expressionRuntime.js";
import { meta } from "#schema";
/**
 * Recursive-descent parser turning expression source into the AST evaluated by
 * CjsControllerExpressionProgram, collecting referenced variable and function
 * names and rejecting identifiers that could reach the JavaScript prototype
 * chain.
 */
export class CjsControllerExpressionParser
{
  /** The expression text. */
  source = "";
  /** The compile options. */
  options = null;
  /** The tokens of source. */
  tokens = null;
  /** The index of the next token to read. */
  index = 0;

  /** The variable names the expression references. */
  variableNames = new Set();

  /** The function names the expression references. */
  functionNames = new Set();

  /**
   * Tokenizes the source up front; a malformed character or unterminated string
   * throws a CjsControllerExpressionCompileError here rather than during Parse.
   *
   * @param {string} source The expression source.
   * @param {object} [options] The program options: externals and functions.
   */
  constructor(source, options)
  {
    this.source = source;
    this.options = options || {};
    this.tokens = Tokenize(source);
  }

  /**
   * Parses the whole source as a single expression and requires that all input
   * is consumed.
   *
   * @returns {object} The expression tree.
   */
  Parse()
  {
    const expression = this.ParseConditional();
    this.Expect("eof");
    return expression;
  }

  /**
   * Parses the ternary `cond ? a : b` level, which is right-associative and the
   * lowest-precedence form.
   *
   * @returns {object} The tree node.
   */
  ParseConditional()
  {
    const condition = this.ParseLogicalOr();
    if (this.Match("operator", "?"))
    {
      const consequent = this.ParseConditional();
      this.Expect("operator", ":");
      const alternate = this.ParseConditional();
      return {
        type: "conditional",
        condition,
        consequent,
        alternate
      };
    }
    return condition;
  }

  /**
   * Parses left-associative `||` chains.
   *
   * @returns {object} The tree node.
   */
  ParseLogicalOr()
  {
    let node = this.ParseLogicalAnd();
    while (this.Match("operator", "||"))
    {
      node = {
        type: "binary",
        operator: "||",
        left: node,
        right: this.ParseLogicalAnd()
      };
    }
    return node;
  }

  /**
   * Parses left-associative `&&` chains, which bind tighter than `||`.
   *
   * @returns {object} The tree node.
   */
  ParseLogicalAnd()
  {
    let node = this.ParseEquality();
    while (this.Match("operator", "&&"))
    {
      node = {
        type: "binary",
        operator: "&&",
        left: node,
        right: this.ParseEquality()
      };
    }
    return node;
  }

  /**
   * Parses left-associative `==` and `!=` chains.
   *
   * @returns {object} The tree node.
   */
  ParseEquality()
  {
    let node = this.ParseComparison();
    while (true)
    {
      if (this.Match("operator", "=="))
      {
        node = {
          type: "binary",
          operator: "==",
          left: node,
          right: this.ParseComparison()
        };
      }
      else if (this.Match("operator", "!="))
      {
        node = {
          type: "binary",
          operator: "!=",
          left: node,
          right: this.ParseComparison()
        };
      }
      else
      {
        return node;
      }
    }
  }

  /**
   * Parses left-associative `<`, `<=`, `>` and `>=` chains, which bind tighter
   * than equality.
   *
   * @returns {object} The tree node.
   */
  ParseComparison()
  {
    let node = this.ParseTerm();
    while (true)
    {
      if (this.Match("operator", "<"))
      {
        node = {
          type: "binary",
          operator: "<",
          left: node,
          right: this.ParseTerm()
        };
      }
      else if (this.Match("operator", "<="))
      {
        node = {
          type: "binary",
          operator: "<=",
          left: node,
          right: this.ParseTerm()
        };
      }
      else if (this.Match("operator", ">"))
      {
        node = {
          type: "binary",
          operator: ">",
          left: node,
          right: this.ParseTerm()
        };
      }
      else if (this.Match("operator", ">="))
      {
        node = {
          type: "binary",
          operator: ">=",
          left: node,
          right: this.ParseTerm()
        };
      }
      else
      {
        return node;
      }
    }
  }

  /**
   * Parses left-associative `+` and `-` chains.
   *
   * @returns {object} The tree node.
   */
  ParseTerm()
  {
    let node = this.ParseFactor();
    while (true)
    {
      if (this.Match("operator", "+"))
      {
        node = {
          type: "binary",
          operator: "+",
          left: node,
          right: this.ParseFactor()
        };
      }
      else if (this.Match("operator", "-"))
      {
        node = {
          type: "binary",
          operator: "-",
          left: node,
          right: this.ParseFactor()
        };
      }
      else
      {
        return node;
      }
    }
  }

  /**
   * Parses left-associative `*`, `/` and `%` chains, which bind tighter than
   * addition.
   *
   * @returns {object} The tree node.
   */
  ParseFactor()
  {
    let node = this.ParseExponent();
    while (true)
    {
      if (this.Match("operator", "*"))
      {
        node = {
          type: "binary",
          operator: "*",
          left: node,
          right: this.ParseExponent()
        };
      }
      else if (this.Match("operator", "/"))
      {
        node = {
          type: "binary",
          operator: "/",
          left: node,
          right: this.ParseExponent()
        };
      }
      else if (this.Match("operator", "%"))
      {
        node = {
          type: "binary",
          operator: "%",
          left: node,
          right: this.ParseExponent()
        };
      }
      else
      {
        return node;
      }
    }
  }

  /**
   * Parses `^` power chains; unlike most languages this level is
   * left-associative here.
   *
   * @returns {object} The tree node.
   */
  ParseExponent()
  {
    let node = this.ParseUnary();
    while (this.Match("operator", "^"))
    {
      node = {
        type: "binary",
        operator: "^",
        left: node,
        right: this.ParseUnary()
      };
    }
    return node;
  }

  /**
   * Parses right-nested prefix `!`, `-` and `+` operators, falling through to a
   * primary when none is present.
   *
   * @returns {object} The tree node.
   */
  ParseUnary()
  {
    if (this.Match("operator", "!"))
    {
      return {
        type: "unary",
        operator: "!",
        argument: this.ParseUnary()
      };
    }
    if (this.Match("operator", "-"))
    {
      return {
        type: "unary",
        operator: "-",
        argument: this.ParseUnary()
      };
    }
    if (this.Match("operator", "+"))
    {
      return {
        type: "unary",
        operator: "+",
        argument: this.ParseUnary()
      };
    }
    return this.ParsePrimary();
  }

  /**
   * Parses a number, string, parenthesized expression, function call, built-in
   * constant, or a variable identifier, recording bare identifiers in
   * `variableNames`. A variable that names one of CONSTANTS becomes a literal
   * node, as evaluation resolved CONSTANTS before anything else.
   *
   * @returns {object} The tree node.
   */
  ParsePrimary()
  {
    const token = this.Peek();
    if (this.Match("number"))
    {
      return {
        type: "literal",
        value: token.value
      };
    }
    if (this.Match("string"))
    {
      return {
        type: "literal",
        value: token.value
      };
    }
    if (this.Match("identifier"))
    {
      const name = String(token.value);
      this.AssertSafeIdentifier(name);
      if (this.Match("operator", "("))
      {
        return this.ParseCall(name);
      }
      // Carbon's Parse reads only the externals it is given (ccpparser.h:19-23); without them, our defaults.
      const constants = this.options.externals ? this.options.externals.constants : CONSTANTS;
      if (name in constants)
      {
        return {
          type: "literal",
          value: constants[name]
        };
      }
      if (this.options.externals && !this.options.externals.variables.includes(name))
      {
        throw this.Error(`Unknown variable '${name}'`);
      }
      this.variableNames.add(name);
      // A name in CONSTANTS reads its constant whatever the context holds, so it is folded here, not looked up per evaluation.
      if (name in CONSTANTS)
      {
        return {
          type: "literal",
          value: CONSTANTS[name]
        };
      }
      return {
        type: "identifier",
        name
      };
    }
    if (this.Match("operator", "("))
    {
      const node = this.ParseConditional();
      this.Expect("operator", ")");
      return node;
    }
    throw this.Error(`Unexpected token '${String(token.value)}'`);
  }

  /**
   * Parses a call argument list after the opening parenthesis and fails
   * compilation when the name resolves to no built-in or caller-supplied
   * function, so unknown functions cannot reach evaluation.
   *
   * The node keeps the function resolved here and the arrays evaluation fills,
   * sized to the argument count, so a call allocates nothing when it runs, as
   * Carbon sizes its program's temp arena at compile
   * (Tr2ControllerExpression.cpp:543-556): `values` holds the argument values,
   * and `applyValues` the context and the values for a non-variadic call with
   * more than FIXED_ARGUMENT_COUNT arguments.
   *
   * @param {string} name The function's name.
   * @returns {object} The call node: its name, argument nodes, function, whether the function is variadic, and its
   *   value arrays.
   */
  ParseCall(name)
  {
    this.AssertSafeIdentifier(name);
    const fn = GetFunction(name, this.options);
    if (!fn)
    {
      throw this.Error(`Unknown function '${name}'`);
    }
    const args = [];
    if (!this.Match("operator", ")"))
    {
      do
      {
        args.push(this.ParseConditional());
      } while (this.Match("operator", ","));
      this.Expect("operator", ")");
    }
    this.functionNames.add(name);
    const variadic = VARIADIC_FUNCTIONS.has(fn);
    return {
      type: "call",
      name,
      args,
      fn,
      variadic,
      values: new Array(args.length).fill(0),
      applyValues: !variadic && args.length > FIXED_ARGUMENT_COUNT ? new Array(args.length + 1).fill(0) : null
    };
  }

  /**
   * Rejects identifiers such as `__proto__`, `constructor` and `globalThis` that
   * could be used to escape the sandboxed evaluator.
   *
   * @param {string} name The identifier.
   */
  AssertSafeIdentifier(name)
  {
    if (BLOCKED_IDENTIFIERS.has(name))
    {
      throw this.Error(`Unsafe identifier '${name}'`);
    }
  }

  /**
   * Returns the token at the cursor without consuming it; the stream always ends
   * with an `eof` token.
   *
   * @returns {object} The token at the cursor.
   */
  Peek()
  {
    return this.tokens[this.index];
  }

  /**
   * Consumes the next token and returns true when it has the given type and, if
   * supplied, the given value; otherwise leaves the cursor untouched.
   *
   * @param {string} type The token type.
   * @param {*} [value] The token value; omitted matches any value.
   * @returns {boolean} Whether the token matched and was consumed.
   */
  Match(type, value)
  {
    const token = this.Peek();
    if (!token || token.type !== type)
    {
      return false;
    }
    if (value !== undefined && token.value !== value)
    {
      return false;
    }
    this.index++;
    return true;
  }

  /**
   * Consumes and returns the next token, throwing a compile error naming the
   * expected form when it does not match.
   *
   * @param {string} type The token type.
   * @param {*} [value] The token value; omitted matches any value.
   * @returns {object} The consumed token.
   */
  Expect(type, value)
  {
    const token = this.Peek();
    if (this.Match(type, value))
    {
      return token;
    }
    throw this.Error(`Expected ${value || type}, got '${token ? String(token.value) : "end of input"}'`);
  }

  /**
   * Builds a compile error carrying the source text and the character position
   * of the current token.
   *
   * @param {string} message The reason.
   * @returns {CjsControllerExpressionCompileError} The error, not thrown.
   */
  Error(message)
  {
    const token = this.Peek();
    return new CjsControllerExpressionCompileError({
      expression: this.source,
      reason: message,
      position: token ? token.position : this.source.length
    });
  }
}

meta.define("CjsControllerExpressionParser")(CjsControllerExpressionParser);
