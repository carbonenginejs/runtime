// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetValue.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetValue.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetValue_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { meta, type } from "#schema";
import { CjsControllerExpressionProgram } from "../expression/CjsControllerExpressionProgram.js";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { CjsControllerExpressionEvaluateError } from "../expression/CjsControllerExpressionEvaluateError.js";
import { Tr2BindingPoint } from "../expression/Tr2BindingPoint.js";


/** @typedef {import("../expression/CjsControllerExpressionCompileError.js").CjsControllerExpressionCompileError} CjsControllerExpressionCompileError */

/**
 * Controller action that evaluates a value expression once on start and writes
 * the result into a bound destination property.
 */
@be.define({
  name: "Tr2ActionSetValue",
  // Tr2ActionSetValue.h:13-15: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction, INotify ],
  // Tr2ActionSetValue_Blue.cpp:12-44, in Carbon's order.
  interfaces: [ ITr2ControllerAction, INotify ],
  // The bound object is its graph holder's: Tr2BindingPoint's IRootPtr is a counted share (Tr2BindingPoint.h:22).
  notOwned: [
    "destination"
  ],
  members: [
    [ be.ATTR, "path", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "destination", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "attribute", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "delayBinding", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "isExpressionValid" ],
    [ be.PROP_RO, "isBindingValid" ],
    [ be.METHOD, "GetDestination", be.WRAP ],
    [ be.METHOD, "GetExpressionTermInfo", be.WRAP ],
    [ be.METHOD, "IsExpressionValid", be.WRAP, "IsAttrExpressionValid" ],
    [ be.METHOD, "EvaluateExpression", be.WRAP ]
  ]
})
export class Tr2ActionSetValue extends ITr2ControllerAction
{
  /** Flattened adapter storage for m_destination.m_path. */


  @type.string
  path = "";

  /** Flattened adapter storage for m_destination.m_object. */


  @type.rootRef("IRoot")
  destination = null;

  /** Flattened adapter storage for m_destination.m_attribute. */


  @type.string
  attribute = "";

  /** m_value: expression compiled when linked or notified. */


  @type.string
  @meta.ui({
    widget: "expression"
  })
  value = "";

  /** m_delayBinding: delays a nonempty path binding until Start. */


  @type.boolean
  delayBinding = false;

  /**
   * Live native READ property; does not compile the expression.
   *
   * @implemented
   * @returns {boolean} Whether a compiled program is held and valid.
   */
  @type.boolean
  get isExpressionValid()
  {
    return this.IsExpressionValid();
  }

  /**
   * Live native READ property; does not resolve a destination.
   *
   * @implemented
   * @returns {boolean} Whether the binding currently resolves.
   */
  @type.boolean
  get isBindingValid()
  {
    return this.IsBindingValid();
  }

  /** m_destination (Tr2BindingPoint) @carbon */
  _bindingPoint = null;

  /** m_evaluator (Tr2ControllerExpression), held as a record of its program and state. */
  _expression = {
    program: null,
    source: ""
  };
  /** @carbon */
  _controller = null;

  /** The evaluation context _getExpressionContext refreshes; made once. */
  _context = CjsControllerExpressionProgram.createContext();

  /**
   * Links the destination when this action does not use delayed binding.
   *
   * @adapted The existing JS binding adapter resolves the destination; an AST
   *   program replaces native bytecode and is retained until a value notification,
   *   relink or unlink.
   * @param {object} controller The driving action controller.
   * @carbon
   */
  Link(controller)
  {
    this._controller = controller;
    if (!this.HasDelayedBinding())
    {
      this.LinkDestination(controller);
    }
    this.CompileExpression();
  }

  /**
   * Unlinks the destination binding and clears the evaluator (Tr2ActionSetValue.cpp:26-31): its program record and
   * its kept context, which lets go of the controller, its owner and this action.
   *
   * @adapted the kept context also lets go of what it holds, as Carbon fills its externals per evaluation and keeps none.
   * @carbon
   */
  Unlink()
  {
    if (this._bindingPoint !== null) this._bindingPoint.Unlink();
    this._expression = {
      program: null,
      source: ""
    };
    this._controller = null;
    const context = this._context;
    context.controller = null;
    context.owner = null;
    context.action = null;
  }

  /**
   * Evaluates the retained value expression and writes a successful result.
   *
   * @adapted Uses the AST compiled for the linked controller; Start's controller
   *   is used only for destination binding. Evaluation failures skip the write,
   *   while successful NaN and infinity results are preserved as in native code.
   *   The existing no-argument/unlinked JavaScript convenience remains; Carbon
   *   requires an invocation controller reference.
   * @param {object} [controller] The driving action controller; the linked one by default, and nothing happens without
   *   one.
   * @carbon
   */
  Start(controller = this._controller)
  {
    if (!controller)
    {
      return;
    }
    if (this.HasDelayedBinding())
    {
      this.LinkDestination(controller);
    }
    if (!this.IsBindingValid())
    {
      return;
    }
    const value = this._evaluateValue();
    if (value === null)
    {
      return;
    }
    this._bindingPoint.SetValue(value);
  }

  /**
   * Relinks or recompiles when authored fields change.
   *
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (!this._controller) return true;
    if (IsMatch(propertyName, "path") || IsMatch(propertyName, "attribute") || IsMatch(propertyName, "destination") || IsMatch(propertyName, "delayBinding"))
    {
      if (!this.HasDelayedBinding()) this.LinkDestination(this._controller);
    }
    if (IsMatch(propertyName, "value"))
    {
      this._expression.program = null;
      this.CompileExpression();
    }
    return true;
  }

  /**
   * Checks whether the binding currently resolves.
   *
   * @implemented
   * @returns {boolean} Whether a binding point exists and resolves.
   * @carbon
   */
  IsBindingValid()
  {
    return this._bindingPoint !== null && this._bindingPoint.IsValid();
  }

  /**
   * Reports retained compilation validity without compiling or rebinding.
   *
   * @implemented
   * @returns {boolean} Whether a compiled program is held and valid.
   * @carbon
   */
  IsExpressionValid()
  {
    const program = this._expression.program;
    return program !== null && program.IsValid();
  }

  /**
   * Carbon's Blue arity adapter (the same property/method name-collision
   * forward all four action classes carry): takes and discards the
   * attribute name. Same forward here for nominal parity.
   *
   * @implemented
   * @param {string} _attributeName The attribute name; unused.
   * @returns {boolean} Whether a compiled program is held and valid.
   */
  IsAttrExpressionValid(_attributeName)
  {
    return this.IsExpressionValid();
  }

  /**
   * Carbon GetDestination (Tr2ActionSetValue.cpp:81-84): the binding's bound object.
   *
   * @implemented
   * @returns {object|null} The binding's bound object.
   */
  GetDestination()
  {
    return this.GetBindingPoint().GetBoundObject();
  }

  /**
   * Gets expression term metadata from the linked controller.
   *
   * @adapted shared AST term records replace native evaluator term metadata;
   *   a linked controller supplies its required GetExpressionTermInfo operation.
   * @returns {object[]} The controller expression terms, followed by the linked controller's terms.
   */
  GetExpressionTermInfo()
  {
    const result = [];
    CjsControllerExpressionProgram.addControllerTermInfo(result);
    if (this._controller !== null) this._controller.GetExpressionTermInfo(result);
    return result;
  }

  /**
   * Evaluates an expression against this action's linked controller.
   *
   * @adapted Returns a number and throws typed JS errors instead of BlueStdResult
   *   and an output argument. The shared AST parser still differs from native
   *   variable binding, arithmetic and float32 evaluation; this is a lifecycle port.
   * @param {string} expression Source text.
   * @returns {number} Successful result, including nonfinite values.
   * @throws {CjsControllerExpressionCompileError} If parsing fails.
   * @throws {CjsControllerExpressionEvaluateError} If unlinked or evaluation fails.
   */
  EvaluateExpression(expression)
  {
    if (!this._controller)
    {
      throw new CjsControllerExpressionEvaluateError({ expression, reason: "controller needs to be running when evaluating expressions" });
    }
    const program = CjsControllerExpressionProgram.Compile(expression, { allowEmpty: false });
    if (!program.IsValid())
    {
      // Preserve the parser's typed error and source position.
      program.Evaluate();
    }
    try
    {
      return Number(program.Evaluate(this._getExpressionContext()));
    }
    catch (cause)
    {
      const error = new CjsControllerExpressionEvaluateError({ expression, reason: cause.message ?? String(cause) });
      error.cause = cause;
      throw error;
    }
  }

  /**
   * Compiles and retains the authored expression for the linked controller.
   * Custom: Extracts native SetExpr calls used by Link and value notification;
   * blank source is invalid. Other expression consumers keep their own policy.
   *
   * @returns {CjsControllerExpressionProgram|null} The compiled program, or null when no controller is linked.
   */
  CompileExpression()
  {
    this._expression = {
      source: this.value,
      program: this._controller ? CjsControllerExpressionProgram.Compile(this.value, { allowEmpty: false }) : null
    };
    return this._expression.program;
  }

  /**
   * Evaluates the retained program, returning zero on unavailable evaluation.
   * Custom: Retains the existing numeric convenience accessor on this action.
   *
   * @returns {number} The evaluated value, or 0 when evaluation is unavailable or fails.
   */
  GetValue()
  {
    return this._evaluateValue() ?? 0;
  }

  /**
   * Evaluates retained state, returning null on failure so Start skips its write.
   * Custom: adapts the retained AST result to native evaluator success/value.
   *
   * @returns {number|null} The evaluated value, or null when there is no linked controller, no valid program, or
   *   evaluation throws.
   */
  _evaluateValue()
  {
    const program = this._expression.program;
    if (!this._controller || program === null || !program.IsValid())
    {
      return null;
    }
    try
    {
      return Number(program.Evaluate(this._getExpressionContext()));
    }
    catch
    {
      return null;
    }
  }

  /**
   * Refreshes and returns this action's kept JS expression context with the compilation controller, its owner and
   * this action; its state machine stays null and its state time 0. Custom: native bytecode uses bound variables and
   * a temporary evaluation arena instead.
   *
   * @returns {object} The kept context.
   */
  _getExpressionContext()
  {
    const controller = this._controller;
    const context = this._context;
    context.controller = controller;
    context.owner = ITr2ControllerAction.getOwner(controller);
    context.action = this;
    return context;
  }

  /**
   * Gets the lazily created binding point, refreshing it from the currently
   * authored path, destination object and attribute on every call.
   * Custom: preserves flattened JavaScript declarations; Carbon embeds the
   * Tr2BindingPoint and exposes its nested members directly.
   *
   * @returns {Tr2BindingPoint} The binding point.
   */
  GetBindingPoint()
  {
    if (!this._bindingPoint)
    {
      this._bindingPoint = new Tr2BindingPoint();
    }
    this._bindingPoint.path = this.path;
    this._bindingPoint.object = this.destination;
    this._bindingPoint.attribute = this.attribute;
    return this._bindingPoint;
  }

  /**
   * Carbon LinkDestination (Tr2ActionSetValue.cpp:103-106): link against the controller's roots.
   *
   * @implemented
   * @param {object} [controller] The controller whose binding path roots the binding links against; the linked one by
   *   default.
   * @carbon
   */
  LinkDestination(controller = this._controller)
  {
    this.GetBindingPoint().Link(controller.GetBindingPathRoots());
  }

  /**
   * Checks whether binding is deferred to Start, which requires both the
   * delayBinding flag and an authored path.
   *
   * @implemented
   * @returns {boolean} Whether delayBinding is set and a path is authored.
   * @carbon
   */
  HasDelayedBinding()
  {
    return this.delayBinding && !!this.path;
  }
}

// Native exposure ends at this concrete table (Tr2ActionSetValue_Blue.cpp:13-15,49).
