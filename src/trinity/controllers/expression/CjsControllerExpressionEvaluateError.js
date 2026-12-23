// Source: parser/include/ccpparser.h (CcpParser::Program)

/**
 * Error raised while evaluating a compiled expression, carrying the source text
 * and the reason.
 */
export class CjsControllerExpressionEvaluateError extends Error
{
  /** Error.prototype.name is shadowed with the class's own name. */
  name = "CjsControllerExpressionEvaluateError";

  /** The expression text. */
  expression = "";
  /** Why evaluation failed. */
  reason = "";

  /**
   * Formats the message as the reason and the full expression; unlike compile
   * errors there is no meaningful source position at evaluation time.
   *
   * @param {{expression: string, reason: string}} data The expression text and why evaluation failed.
   */
  constructor(data)
  {
    super(`Error evaluating expression: ${data.reason} (${data.expression})`);
    this.expression = data.expression;
    this.reason = data.reason;
  }
}
