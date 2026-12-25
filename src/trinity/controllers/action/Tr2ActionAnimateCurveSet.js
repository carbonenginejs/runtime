// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateCurveSet.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateCurveSet.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateCurveSet_Blue.cpp
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { IsMatch, blue, INotify } from "#blue";
import { CjsControllerExpressionEvaluateError } from "../expression/CjsControllerExpressionEvaluateError.js";
import { CjsControllerExpressionProgram } from "../expression/CjsControllerExpressionProgram.js";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { ITr2Updateable } from "../../core/ITr2Updateable.js";


/**
 * Controller action that registers for per-frame updates and drives a curve
 * set's playhead from an expression, by default the elapsed state time.
 */
@be.define({
  name: "Tr2ActionAnimateCurveSet",
  // Tr2ActionAnimateCurveSet.h:12-15: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction, ITr2Updateable, INotify ],
  // Tr2ActionAnimateCurveSet_Blue.cpp:12-31, in Carbon's order.
  interfaces: [ ITr2ControllerAction, ITr2Updateable, INotify ],
  members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "curveSet", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "isExpressionValid" ],
    [ be.METHOD, "GetExpressionTermInfo", be.WRAP ],
    [ be.METHOD, "IsExpressionValid", be.WRAP, "IsAttrExpressionValid" ],
    [ be.METHOD, "EvaluateExpression", be.WRAP ]
  ]
})
export class Tr2ActionAnimateCurveSet extends ITr2ControllerAction
{
  /** m_value: expression text, recompiled by Link and its NOTIFY callback. */


  @type.string
  @meta.ui({
    widget: "expression"
  })
  value = "StateTime()";

  /** m_curveSet: the curve set whose playhead this action drives. */
  @type.object.ref("TriCurveSet")
  curveSet = null;

  /**
   * Live readonly validity of the retained expression evaluator, which Carbon maps to IsExpressionValid
   * (Tr2ActionAnimateCurveSet_Blue.cpp:20).
   *
   * @implemented
   * @returns {boolean} Whether a compiled program is held and valid.
   */
  @type.boolean
  get isExpressionValid()
  {
    return this.IsExpressionValid();
  }

  /** AST evaluator cache and timestamps replace native evaluator storage. */
  _runtime = CjsControllerExpressionProgram.createRuntimeState();

  /**
   * Links this action to a controller and compiles its expression.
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
   * @adapted the retained JS cache reset also zeros its timestamps, unlike native
   *   Unlink which clears only the controller and evaluator.
   * @carbon
   */
  Unlink()
  {
    this._runtime = CjsControllerExpressionProgram.createRuntimeState();
  }

  /**
   * Starts timeline updates for this action.
   *
   * @adapted retains the JS optional-controller convenience and records the
   *   supplied controller and last time; native Start only sets the start time.
   * @param {object} [controller] The driving action controller; the linked one by default. Nothing happens without a
   *   controller or a curve set.
   * @carbon
   */
  Start(controller = this._runtime.controller)
  {
    if (!controller || !this.curveSet)
    {
      return;
    }
    this._runtime.controller = controller;
    this._runtime.startTime = blue.os.GetCurrentFrameTime();
    this._runtime.lastTime = this._runtime.startTime;
    controller.RegisterUpdateable(this);
  }

  /**
   * Stops timeline updates for this action.
   *
   * @adapted an omitted controller uses the stored JS link; no link is a no-op.
   * @param {object|null} [controller] The driving action controller; the linked one by default.
   * @carbon
   */
  Stop(controller = this._runtime.controller)
  {
    if (controller) controller.UnRegisterUpdateable(this);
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
   * Applies the retained evaluator result to the curve set and records every tick.
   *
   * @adapted the existing CSP-safe AST context, kept and refreshed in place of Carbon's stack time buffer, and numeric
   *   result conversion represent native expression evaluation. Evaluation errors skip ApplyTime;
   *   successful nonfinite results and target errors remain visible. Stored text does not
   *   compile during Update; Link or OnModified owns recompilation.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} simTime Simulation time in Blue ticks, stored as the last update time.
   * @carbon
   */
  Update(_realTime, simTime)
  {
    this._runtime.lastTime = simTime;
    if (!this.curveSet) return;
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
      // Native Eval reports failure separately from a successfully returned float.
      return;
    }
    this.curveSet.ApplyTime(value);
  }

  /**
   * Recompiles when the expression changes.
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
   * Checks whether the value expression compiled when Link or a value edit last set it; null stands for Carbon's
   * empty program before Link and after Unlink.
   *
   * @adapted reads the retained AST program from `_runtime` where Carbon asks m_evaluator, which holds CcpParser
   *   bytecode.
   * @returns {boolean} Whether a compiled program is held and valid.
   * @carbon
   */
  IsExpressionValid()
  {
    return this._runtime.program !== null && this._runtime.program.IsValid();
  }

  /**
   * Carbon's Blue arity adapter (Tr2ActionAnimateCurveSet.cpp:99-102): the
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
   * Gets expression term metadata.
   *
   * @adapted the shared AST adapter supplies term records instead of native
   *   Tr2ExpressionTermInfo instances, followed by linked controller records.
   * @returns {object[]} The controller expression terms, followed by the linked controller's terms.
   */
  GetExpressionTermInfo()
  {
    const result = [];
    CjsControllerExpressionProgram.addControllerTermInfo(result);
    if (this._runtime.controller) this._runtime.controller.GetExpressionTermInfo(result);
    return result;
  }

  /**
   * Evaluates an arbitrary expression.
   *
   * @adapted retains the existing AST convenience return of zero for invalid
   *   syntax, unlike native BlueStdResult errors.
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
    const program = CjsControllerExpressionProgram.compileCached(state, expression, 0, null);
    if (!program.IsValid())
    {
      return 0;
    }
    return Number(program.Evaluate(CjsControllerExpressionProgram.refreshActionContext(controller, ITr2ControllerAction.getOwner(controller), this._runtime, this))) || 0;
  }

  /**
   * Compiles the authored time expression, reusing the cached program while the
   * expression text is unchanged. This JS-only helper owns the AST cache.
   *
   * @returns {CjsControllerExpressionProgram} The compiled program.
   */
  CompileExpression()
  {
    return CjsControllerExpressionProgram.compileCached(this._runtime, this.value, 0, null);
  }
}

// Native exposure ends at this concrete table (Tr2ActionAnimateCurveSet_Blue.cpp:13-16,36).
