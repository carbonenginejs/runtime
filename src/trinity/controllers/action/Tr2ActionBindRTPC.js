// Source: trinity/trinity/Controllers/Actions/Tr2ActionBindRTPC.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionBindRTPC.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionBindRTPC_Blue.cpp
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { IsMatch, blue, INotify, BlueClasses } from "#blue";
import { CjsControllerExpressionEvaluateError } from "../expression/CjsControllerExpressionEvaluateError.js";
import { CjsControllerExpressionProgram } from "../expression/CjsControllerExpressionProgram.js";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { ITr2SoundEmitterOwner } from "../../eve/ITr2SoundEmitterOwner.js";
import { ITr2Updateable } from "../../core/ITr2Updateable.js";


/**
 * Controller action that registers for per-frame updates and pushes an
 * expression-driven value into a named Wwise real-time parameter on a sound
 * emitter.
 */
@be.define({
  name: "Tr2ActionBindRTPC",
  // Tr2ActionBindRTPC.h:16-19: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction, ITr2Updateable, INotify ],
  // Tr2ActionBindRTPC_Blue.cpp:13-46, in Carbon's order.
  interfaces: [ ITr2ControllerAction, ITr2Updateable, INotify ],
  members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "emitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rtpcName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curve", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "isExpressionValid" ],
    [ be.METHOD, "GetExpressionTermInfo", be.WRAP ],
    [ be.METHOD, "IsExpressionValid", be.WRAP, "IsAttrExpressionValid" ],
    [ be.METHOD, "EvaluateExpression", be.WRAP ],
    [ be.METHOD, "StartWithController", be.WRAP ],
    [ be.METHOD, "StopWithController", be.WRAP ]
  ]
})
export class Tr2ActionBindRTPC extends ITr2ControllerAction
{
  /**
   * Expression evaluated each update to produce the RTPC value.
   * @type {string}
   */


  @type.sharedString
  @meta.ui({
    widget: "expression"
  })
  value = "";

  /**
   * Name of the sound emitter receiving the RTPC updates.
   * @type {string}
   */
  @type.sharedString
  @meta.ui({
    widget: "observer-name"
  })
  emitter = "";

  /**
   * Wwise real-time parameter name; native storage is std::wstring.
   * @type {string}
   */
  @type.wstring
  rtpcName = "";

  /**
   * Optional scalar curve sampled by the expression Curve(time) helper.
   * @type {ITriScalarFunction|null}
   */
  @type.object.ref("ITriScalarFunction")
  curve = null;

  /**
   * Live readonly validity of the retained AST evaluator, without recompilation.
   *
   * @adapted holds Carbon's IsExpressionValid body as the property getter; the method of that name here compiles
   *   before it answers. Reads the retained AST program from `_runtime` where Carbon asks m_evaluator, which holds
   *   CcpParser bytecode.
   * @returns {boolean} Whether a valid compiled expression is retained.
   */
  @type.boolean
  get isExpressionValid()
  {
    return this._runtime.program !== null && this._runtime.program.IsValid();
  }

  /** AST evaluator, clock and kept context record replace native evaluator/buffer storage. */
  _runtime = CjsControllerExpressionProgram.createRuntimeState();

  /** The extra functions this action's expressions compile with (Tr2ActionBindRTPC.cpp:34-35), made once. */
  _functions = {
    Curve: (_ctx, time) => this.GetCurveValue(Number(time))
  };

  /**
   * Native m_emitter: the RTPC target retained by Start.
   *
   * @carbon
   */
  _emitter = null;

  /**
   * Links and compiles the RTPC value expression.
   *
   * @adapted a CSP-safe AST program replaces native parser bytecode.
   * @param {object} controller The driving action controller.
   * @carbon
   */
  Link(controller)
  {
    this._runtime.controller = controller;
    this.CompileExpression();
  }

  /**
   * Clears runtime expression state.
   *
   * @adapted the existing JS cache reset also resets timestamps; native clears
   *   only its controller and evaluator. The emitter remains retained in both.
   * @carbon
   */
  Unlink()
  {
    this._runtime = CjsControllerExpressionProgram.createRuntimeState();
  }

  /**
   * Starts RTPC updates.
   *
   * @adapted takes the linked controller by default, and keeps it and the last time on the runtime state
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
    this._runtime.controller = controller;
    this._runtime.startTime = blue.os.GetCurrentFrameTime();
    this._runtime.lastTime = this._runtime.startTime;
    controller.RegisterUpdateable(this);

    const controllerOwner = controller.GetOwner();
    const emitters = controllerOwner === null ? null : controllerOwner.QueryInterface(ITr2SoundEmitterOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (emitters !== null)
    {
      const emitter = emitters.FindSoundEmitter(this.emitter);
      if (emitter)
      {
        this._emitter = emitter;
      }
    }
  }

  /**
   * Starts manually with an explicit controller.
   *
   * @adapted JavaScript TypeError represents native Python null-argument errors.
   * @param {object} controller The driving action controller; a missing one throws a TypeError.
   */
  StartWithController(controller)
  {
    this.Start(ITr2ControllerAction.requireController(controller, "StartWithController"));
  }

  /**
   * Stops RTPC updates.
   *
   * @adapted the omitted-controller JS convenience uses the current link, if any.
   * @param {object|null} [controller] The driving action controller; the linked one by default.
   * @carbon
   */
  Stop(controller = this._runtime.controller)
  {
    if (controller) controller.UnRegisterUpdateable(this);
  }

  /**
   * Stops manually with an explicit controller.
   *
   * @adapted JavaScript TypeError represents native Python null-argument errors.
   * @param {object} controller The driving action controller; a missing one throws a TypeError.
   */
  StopWithController(controller)
  {
    this.Stop(ITr2ControllerAction.requireController(controller, "StopWithController"));
  }

  /**
   * Evaluates the retained program each tick and updates the target RTPC.
   *
   * @adapted the CSP-safe AST context, kept and refreshed in place, replaces native ExtraBuffer/bytecode.
   *   Evaluation failures skip the target; successful NaN/Infinity are preserved.
   *   Required target errors remain visible outside the evaluator failure boundary.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} simTime Simulation time in Blue ticks, stored as the last update time.
   * @carbon
   */
  Update(_realTime, simTime)
  {
    this._runtime.lastTime = simTime;
    const controller = this._runtime.controller;
    const program = this._runtime.program;
    if (!program || !program.IsValid()) return;
    let value;
    try
    {
      value = Number(program.Evaluate(CjsControllerExpressionProgram.refreshActionContext(controller, ITr2ControllerAction.getOwner(controller), this._runtime, this)));
    }
    catch
    {
      // Native Eval returns a success flag separately from its numeric result.
      return;
    }
    if (this._emitter) this._emitter.SetRTPC(this.rtpcName, value);
  }

  /**
   * Recompiles when the authored value receives its notification.
   *
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (this._runtime.controller && IsMatch(propertyName, "value"))
    {
      this._runtime.program = null;
      this.CompileExpression();
    }
    return true;
  }

  /**
   * Checks whether the expression compiles.
   *
   * @adapted retains the JS explicit lazy-compilation helper. The live property
   *   observes the retained program without compiling.
   * @returns {boolean} Whether the value expression compiles.
   * @carbon
   */
  IsExpressionValid()
  {
    return this.CompileExpression().IsValid();
  }

  /**
   * Carbon's Blue arity adapter (Tr2ActionBindRTPC.cpp:134, the same
   * property/method name-collision forward all four action classes carry):
   * takes and discards the attribute name. Same forward here for nominal
   * parity.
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
   * Gets a curve value for expression helpers.
   * Returns zero for no curve; a present ITriScalarFunction supplies GetValueAt.
   *
   * @implemented
   * @param {number} time The time the curve is sampled at.
   * @returns {number} The curve's value, or 0 without a curve.
   * @carbon
   */
  GetCurveValue(time)
  {
    return this.curve ? this.curve.GetValueAt(time) : 0;
  }

  /**
   * Gets expression term metadata from the linked controller.
   *
   * @adapted shared AST term records replace native Tr2ExpressionTermInfo objects.
   * @returns {object[]} The controller expression terms with Curve, followed by the linked controller's terms.
   */
  GetExpressionTermInfo()
  {
    const result = [];
    CjsControllerExpressionProgram.addControllerTermInfo(result, {
      curve: true
    });
    if (this._runtime.controller) this._runtime.controller.GetExpressionTermInfo(result);
    return result;
  }

  /**
   * Evaluates an expression against this action's controller context.
   *
   * @adapted retains the zero fallback for invalid syntax rather than native
   *   BlueStdResult error returns.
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
   * This JS-only helper owns the CSP-safe AST cache.
   *
   * @returns {CjsControllerExpressionProgram} The compiled program.
   */
  CompileExpression()
  {
    return CjsControllerExpressionProgram.compileCached(this._runtime, this.value, 0, this._functions);
  }
}

// Native exposure ends at this concrete table (Tr2ActionBindRTPC_Blue.cpp:14-17,52).
