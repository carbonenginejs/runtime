// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateValue.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateValue.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateValue_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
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
   */
  @type.boolean
  get isExpressionValid()
  {
    const program = this._runtime.program;
    return program !== null && program.IsValid();
  }

  /** m_destination (Tr2BindingPoint) @carbon */
  _bindingPoint = null;

  /** m_evaluator's program, with m_controller, m_startTime and m_lastSimTime, held as one record. */
  _runtime = CjsControllerExpressionProgram.createRuntimeState();

  /**
   * Links the destination and compiles the value expression.
   *
   * @adapted retains the shared AST compiler and flattened binding adapter
   *   instead of native bytecode and embedded binding-point storage.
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
   * @adapted evaluates retained AST state instead of native bytecode. Failed
   *   evaluation skips the write; binding write errors remain observable. Updates
   *   never recompile unnotified source edits (native cpp:90-104).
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
    const context = CjsControllerExpressionProgram.makeActionContext(controller, owner, this._runtime, { action: this });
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
      source: ""
    };
    const program = CjsControllerExpressionProgram.compileCached(state, expression, 0, {
      Curve: (_ctx, time) => this.GetCurveValue(Number(time))
    });
    if (!program.IsValid())
    {
      return 0;
    }
    return Number(program.Evaluate(CjsControllerExpressionProgram.makeActionContext(controller, ITr2ControllerAction.getOwner(controller), this._runtime, {
      action: this
    }))) || 0;
  }

  /**
   * Compiles the authored value expression with the `Curve` function bound to
   * this action's curve, reusing the cached program while the text is unchanged.
   * Custom: retained AST cache replaces native evaluator SetExpr; Link,
   * notifications and the existing validity-query adapter call it.
   */
  CompileExpression()
  {
    return CjsControllerExpressionProgram.compileCached(this._runtime, this.value, 0, {
      Curve: (_ctx, time) => this.GetCurveValue(Number(time))
    });
  }

  /**
   * Gets the lazily created binding point, refreshing it from the currently
   * authored path, destination object and attribute on every call.
   * Custom: preserves flattened JS storage instead of the native embedded point.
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
   * @carbon
   */
  HasDelayedBinding()
  {
    return this.delayBinding && !!this.path;
  }
}

// Native exposure ends at this concrete table (Tr2ActionAnimateValue_Blue.cpp:13-16,51).
