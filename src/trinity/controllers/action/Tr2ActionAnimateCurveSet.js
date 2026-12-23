// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateCurveSet.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateCurveSet.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionAnimateCurveSet_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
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
  value = "StateTime()";

  /** m_curveSet: the curve set whose playhead this action drives. */
  @type.object.ref("TriCurveSet")
  curveSet = null;

  /**
   * Live readonly validity of the retained expression evaluator.
   *
   * @adapted
   */
  @type.boolean
  get isExpressionValid()
  {
    return this._runtime.program !== null && this._runtime.program.IsValid();
  }

  /** AST evaluator cache and timestamps replace native evaluator storage. */
  _runtime = CjsControllerExpressionProgram.createRuntimeState();

  /**
   * Links this action to a controller and compiles its expression.
   *
   * @adapted a CSP-safe AST program replaces native parser bytecode.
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
   * @adapted the existing CSP-safe AST context and numeric result conversion
   *   represent native expression evaluation. Evaluation errors skip ApplyTime;
   *   successful nonfinite results and target errors remain visible. Stored text does not
   *   compile during Update; Link or OnModified owns recompilation.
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
      value = Number(program.Evaluate(CjsControllerExpressionProgram.makeActionContext(controller, ITr2ControllerAction.getOwner(controller), this._runtime, {
        action: this
      })));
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
   * Checks whether the value expression compiles.
   *
   * @adapted retains the JS explicit lazy-compilation helper. The live property
   *   observes the retained evaluator without compiling, as native does.
   * @carbon
   */
  IsExpressionValid()
  {
    return this.CompileExpression().IsValid();
  }

  /**
   * Carbon's Blue arity adapter (Tr2ActionAnimateCurveSet.cpp:99-102): the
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
   * Gets expression term metadata.
   *
   * @adapted the shared AST adapter supplies term records instead of native
   *   Tr2ExpressionTermInfo instances, followed by linked controller records.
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
      source: ""
    };
    const program = CjsControllerExpressionProgram.compileCached(state, expression, 0);
    if (!program.IsValid())
    {
      return 0;
    }
    return Number(program.Evaluate(CjsControllerExpressionProgram.makeActionContext(controller, ITr2ControllerAction.getOwner(controller), this._runtime, {
      action: this
    }))) || 0;
  }

  /**
   * Compiles the authored time expression, reusing the cached program while the
   * expression text is unchanged. This JS-only helper owns the AST cache.
   */
  CompileExpression()
  {
    return CjsControllerExpressionProgram.compileCached(this._runtime, this.value, 0);
  }
}

// Native exposure ends at this concrete table (Tr2ActionAnimateCurveSet_Blue.cpp:13-16,36).
