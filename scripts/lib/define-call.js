// The post-class define spellings the audits read from an AST: `meta.define(Class, { ... })`, the curried
// `be.define({ ... })(Class)` and `meta.define({ ... })(Class)`, and `CjsSchema.define(Class, { ... })`, which the
// schema keeps for callers outside the package.

/**
 * The class and the definition object a top-level define call names.
 *
 * @param {object|null|undefined} call A CallExpression node, or anything else.
 * @returns {{target: string, definition: object}|null} The class binding's name and the definition's
 *   ObjectExpression, or null when the call is not a post-class define with an object definition.
 */
export function defineCallDefinition(call)
{
  if (call?.type !== "CallExpression" || call.arguments[0]?.type !== "Identifier") return null;
  const callee = call.callee;
  // meta.define(Class, { ... }) and CjsSchema.define(Class, { ... }).
  if (callee?.type === "MemberExpression" && !callee.computed && callee.property?.name === "define"
    && [ "meta", "CjsSchema" ].includes(callee.object?.name))
  {
    const definition = call.arguments[1];
    return definition?.type === "ObjectExpression" ? { target: call.arguments[0].name, definition } : null;
  }
  // be.define({ ... })(Class) and meta.define({ ... })(Class).
  if (callee?.type === "CallExpression" && callee.callee?.type === "MemberExpression" && !callee.callee.computed
    && callee.callee.property?.name === "define" && [ "be", "meta" ].includes(callee.callee.object?.name))
  {
    const definition = callee.arguments[0];
    return definition?.type === "ObjectExpression" ? { target: call.arguments[0].name, definition } : null;
  }
  return null;
}
