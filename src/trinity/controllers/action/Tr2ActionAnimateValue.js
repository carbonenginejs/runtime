// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateValue.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateValue.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateValue_Blue.cpp
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { IsMatch, blue } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { CjsControllerExpressionEvaluateError } from "../expression/CjsControllerExpressionEvaluateError.js";
import { CjsControllerExpressionProgram } from "../expression/CjsControllerExpressionProgram.js";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { ITr2Updateable } from "../../core/ITr2Updateable.js";
import { Tr2BindingPoint } from "../expression/Tr2BindingPoint.js";


/**
 * Controller action that registers for per-frame updates and continuously writes
 * an expression-driven value, by default the action's curve sampled at state
 * time, into a bound destination property.
 */
@be.define({
  name: "Tr2ActionAnimateValue",
  // Tr2ActionAnimateValue.h:16-19: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction, ITr2Updateable, INotify ],
  // Tr2ActionAnimateValue_Blue.cpp:12-46, in Carbon's order.
  interfaces: [ ITr2ControllerAction, ITr2Updateable, INotify ],
  // The bound object is its graph holder's: Tr2BindingPoint's IRootPtr is a counted share (Tr2BindingPoint.h:22).
  notOwned: [
    "destination"
  ],
  members: [
    [ be.ATTR, "path", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "destination", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "attribute", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "curve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "delayBinding", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "isBindingValid" ],
    [ be.PROP_RO, "isExpressionValid" ],
    [ be.METHOD, "GetDestination", be.WRAP ],
    [ be.METHOD, "GetExpressionTermInfo", be.WRAP ],
    [ be.METHOD, "IsExpressionValid", be.WRAP, "IsAttrExpressionValid" ],
    [ be.METHOD, "EvaluateExpression", be.WRAP ]
  ]
})
export class Tr2ActionAnimateValue extends ITr2ControllerAction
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
  value = "Curve(StateTime())";

  /** m_curve: native scalar curve, without member notification. */
  @type.object.ref("ITriScalarFunction")
  curve = null;

  /** m_delayBinding: defers a nonempty path binding to Start. */


  @type.boolean
  delayBinding = false;

  /**
   * Live native READ property reporting the current binding.
   *
   * @implemented
   * @returns {boolean} Whether the binding currently resolves.
   */
  @type.boolean
  get isBindingValid()
  {
    return this.IsBindingValid();
  }

  /**
   * Live native READ property observing retained compilation without compiling.
   *
   * @implemented
   * @returns {boolean} Whether a compiled program is held and valid.
   */
  @type.boolean
  get isExpressionValid()
  {
    const program = this._runtime.program;
    return program !== null && program.IsValid();
  }

  /** m_destination (Tr2BindingPoint) @carbon */
  _bindingPoint = null;

  /** m_evaluator's program, with m_controller, m_startTime, m_lastSimTime and the kept context, held as one record. */
  _runtime = CjsControllerExpressionProgram.createRuntimeState();

  /** The extra functions this action's expressions compile with (Tr2ActionAnimateValue.cpp:33-34), made once. */
  _functions = {
    Curve: (_ctx, time) => this.GetCurveValue(Number(time))
  };

  /**
   * Links the destination and compiles the value expression.
   *
   * @adapted retains the shared AST compiler and flattened binding adapter
   *   instead of native bytecode and embedded binding-point storage.
   * @param {object} controller The driving action controller.
   * @carbon
   */
  Link(controller)
  {
    this._runtime.controller = controller;
    if (!this.HasDelayedBinding())
    {
      this.LinkDestination(controller);
    }
    this.CompileExpression();
  }

  /**
   * Clears the binding and evaluation state; Stop owns update unregistration.
   *
   * @adapted resets the shared AST runtime record, including its times; native
   *   clears the evaluator/controller while retaining the two time fields.
   * @carbon
   */
  Unlink()
  {
    if (this._bindingPoint !== null) this._bindingPoint.Unlink();
    this._runtime = CjsControllerExpressionProgram.createRuntimeState();
  }

  /**
   * Starts updating the destination value.
   *
   * @adapted retains optional linked-controller invocation, rebinding invalid
   *   destinations, replacing the evaluation controller and setting lastTime.
   *   Native Start only rebinds delayed destinations and sets startTime before
   *   registering; those existing non-update adapter differences remain deferred.
   * @param {object} [controller] The driving action controller; the linked one by default, and nothing happens without
   *   one.
   * @carbon
   */
  Start(controller = this._runtime.controller)
  {
    if (!controller)
    {
      return;
    }
    const owner = ITr2ControllerAction.getOwner(controller);
    this._runtime.controller = controller;
    if (this.HasDelayedBinding() || !this.IsBindingValid())
    {
      this.LinkDestination(controller, owner);
    }
    if (!this.IsBindingValid())
    {
      return;
    }
    this._runtime.startTime = blue.os.GetCurrentFrameTime();
    this._runtime.lastTime = this._runtime.startTime;
    controller.RegisterUpdateable(this);
  }

  /**
   * Stops updating the destination value.
   *
   * @adapted retains optional linked-controller invocation and unlinked no-op;
   *   native requires a controller reference and directly unregisters the action.
   * @param {object|null} [controller] The driving action controller; the linked one by default.
   * @carbon
   */
  Stop(controller = this._runtime.controller)
  {
    if (controller !== null) controller.UnRegisterUpdateable(this);
  }

  /**
   * Rebases stored simulation time.
   *
   * @implemented
   * @param {number} diff Seconds added to the sim clock.
   * @carbon
   */
  RebaseSimTime(diff)
  {
    this._runtime.startTime += diff;
    this._runtime.lastTime += diff;
  }

  /**
   * Evaluates and writes the animated value.
   *
   * @adapted evaluates retained AST state instead of native bytecode, over the kept context refreshed in place of
   *   Carbon's stack ExtraBuffer. Failed evaluation skips the write; binding write errors remain observable. Updates
   *   never recompile unnotified source edits (native cpp:90-104).
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} simTime Simulation time in Blue ticks, stored as the last update time.
   * @carbon
   */
  Update(_realTime, simTime)
  {
    this._runtime.lastTime = simTime;
    const controller = this._runtime.controller;
    if (!controller)
    {
      return;
    }
    const program = this._runtime.program;
    if (!this.IsBindingValid() || !program || !program.IsValid())
    {
      return;
    }
    const owner = ITr2ControllerAction.getOwner(controller);
    const context = CjsControllerExpressionProgram.refreshActionContext(controller, owner, this._runtime, this);
    let value;
    try
    {
      value = program.Evaluate(context);
    }
    catch
    {
      return;
    }
    this.GetBindingPoint().SetValue(value);
  }

  /**
   * Carbon OnModified (Tr2ActionAnimateValue.cpp:106-124).
   *
   * @adapted on a value change Carbon calls m_evaluator.SetExpr with the
   *   controller and its extra functions; ours drops the compiled program and
   *   recompiles through CjsControllerExpressionProgram with a Curve function.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (!this._runtime.controller) return true;
    if (IsMatch(propertyName, "path") || IsMatch(propertyName, "attribute") || IsMatch(propertyName, "destination") || IsMatch(propertyName, "delayBinding"))
    {
      if (!this.HasDelayedBinding()) this.LinkDestination(this._runtime.controller);
    }
    if (IsMatch(propertyName, "value"))
    {
      this._runtime.program = null;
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
   * Checks whether the value expression compiles.
   *
   * @adapted retains compile-on-query behavior; native observes its retained
   *   evaluator without compiling. Queries can therefore adopt unnotified edits.
   * @returns {boolean} Whether the value expression compiles.
   * @carbon
   */
  IsExpressionValid()
  {
    return this.CompileExpression().IsValid();
  }

  /**
   * Carbon's Blue arity adapter (Tr2ActionAnimateValue.cpp:150-153): the
   * scripting layer exposes the PROPERTY isExpressionValid AND the METHOD
   * IsExpressionValid(attrName), which cannot share one C++ function, so
   * this forward takes and discards the attribute name. Same forward here
   * for nominal parity.
   *
   * @implemented
   * @param {string} _attributeName The attribute name; unused.
   * @returns {boolean} Whether the value expression compiles.
   */
  IsAttrExpressionValid(_attributeName)
  {
    return this.IsExpressionValid();
  }

  /**
   * Gets a curve value for the expression helper.
   *
   * @adapted retains shared JS curve-shape coercion and fallback behavior;
   *   native calls ITriScalarFunction.GetValueAt directly, returning zero if null.
   * @param {number} time The time the curve is sampled at.
   * @returns {number} The curve's value, from CjsControllerExpressionProgram.getCurveValue.
   * @carbon
   */
  GetCurveValue(time)
  {
    return CjsControllerExpressionProgram.getCurveValue(this.curve, time);
  }

  /**
   * Carbon GetDestination (Tr2ActionAnimateValue.cpp:145-148): the binding's bound object.
   *
   * @implemented
   * @returns {object|null} The binding's bound object.
   */
  GetDestination()
  {
    return this.GetBindingPoint().GetBoundObject();
  }

  /**
   * Gets expression term metadata.
   *
   * @adapted shared AST term records replace native evaluator metadata; a
   *   linked controller supplies its required GetExpressionTermInfo operation.
   * @returns {object[]} The controller expression terms with Curve, followed by the linked controller's terms.
   */
  GetExpressionTermInfo()
  {
    const result = [];
    CjsControllerExpressionProgram.addControllerTermInfo(result, {
      curve: true
    });
    if (this._runtime.controller !== null) this._runtime.controller.GetExpressionTermInfo(result);
    return result;
  }

  /**
   * Evaluates an arbitrary expression.
   *
   * @adapted retains numeric zero for invalid/NaN results instead of native
   *   BlueStdResult failures, and evaluates in float64.
   * @param {string} expression Source text.
   * @returns {number} The value.
   * @throws {CjsControllerExpressionEvaluateError} If no controller is linked.
   */
  EvaluateExpression(expression)
  {
    const controller = this._runtime.controller;
    if (controller === null)
    {
      throw new CjsControllerExpressionEvaluateError({ expression, reason: "controller needs to be running when evaluating expressions" });
    }
    const state = {
      program: null,
      source: "",
      functions: null
    };
    const program = CjsControllerExpressionProgram.compileCached(state, expression, 0, this._functions);
    if (!program.IsValid())
    {
      return 0;
    }
    return Number(program.Evaluate(CjsControllerExpressionProgram.refreshActionContext(controller, ITr2ControllerAction.getOwner(controller), this._runtime, this))) || 0;
  }

  /**
   * Compiles the authored value expression with the `Curve` function bound to
   * this action's curve, reusing the cached program while the text is unchanged.
   * Custom: retained AST cache replaces native evaluator SetExpr; Link,
   * notifications and the existing validity-query adapter call it.
   *
   * @returns {CjsControllerExpressionProgram} The compiled program.
   */
  CompileExpression()
  {
    return CjsControllerExpressionProgram.compileCached(this._runtime, this.value, 0, this._functions);
  }

  /**
   * Gets the lazily created binding point, refreshing it from the currently
   * authored path, destination object and attribute on every call.
   * Custom: preserves flattened JS storage instead of the native embedded point.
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
   * Carbon LinkDestination (Tr2ActionAnimateValue.cpp:168-171): link against the controller's roots.
   *
   * @implemented
   * @param {object} [controller] The controller whose binding path roots the binding links against; the linked one by
   *   default.
   * @carbon
   */
  LinkDestination(controller = this._runtime.controller)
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

// Native exposure ends at this concrete table (Tr2ActionAnimateValue_Blue.cpp:13-16,51).
