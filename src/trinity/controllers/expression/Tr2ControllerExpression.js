import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Controllers/Tr2ControllerExpression.h
// Source: trinity/trinity/Controllers/Tr2ControllerExpression.cpp
import { exposure as be } from "#be";
import { meta, type, SettingCategory } from "#schema";
import { Tr2StateMachine } from "../state/Tr2StateMachine.js";
import { CjsControllerExpressionProgram } from "./CjsControllerExpressionProgram.js";


/**
 * Holds one compiled expression bound to a controller or state machine, together
 * with the variable dirty mask that says when it needs re-evaluating.
 * Native is a plain helper: registration and runtime member descriptions serve
 * existing JavaScript bindings, without a native Blue query table. The AST
 * evaluator adapter and its recorded parser gaps remain unchanged.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2ControllerExpression",
  notOwned: [
    "stateMachine",
    "controller"
  ]
})
export class Tr2ControllerExpression
{
  /**
   * g_controllerFunctionOverrideEnabled (cpp:18, :23): the ShipSpeed,
   * ShipMaxSpeed and server-time terms read the three settings below instead
   * of the owner and the frame clock.
   */
  @be.setting({
    name: "controllerFunctionOverrideEnabled",
    category: SettingCategory.CONTROLLERS
  })
  static controllerFunctionOverrideEnabled = false;

  /** g_controllerShipSpeed (cpp:19, :24): ShipSpeed while overriding. */
  @be.setting({
    name: "controllerShipSpeed",
    category: SettingCategory.CONTROLLERS
  })
  static controllerShipSpeed = 0;

  /** g_controllerShipMaxSpeed (cpp:20, :25): ShipMaxSpeed while overriding. */
  @be.setting({
    name: "controllerShipMaxSpeed",
    category: SettingCategory.CONTROLLERS
  })
  static controllerShipMaxSpeed = 1;

  /**
   * g_controllerServerTime (cpp:21, :26): the server time while overriding.
   * Blue ticks on the runtime epoch, as every Blue time here; Carbon's is
   * absolute FILETIME (see CcpTime.timeToFileTime).
   */
  @be.setting({
    name: "controllerServerTime",
    category: SettingCategory.CONTROLLERS
  })
  static controllerServerTime = 0;

  /**
   * Compiled JavaScript parser program; not persisted.
   *
   * @carbon
   */
  @type.rawStruct("CcpParser::Program")
  program = null;

  /**
   * State-machine overload context, or null.
   *
   * @carbon
   */
  @type.object.ref("Tr2StateMachine")
  stateMachine = null;

  /**
   * Action controller whose expression buffer and owner are read.
   *
   * @carbon
   */
  @type.object.ref("ITr2ActionController")
  controller = null;

  /**
   * Cached variable dirty mask used to avoid unnecessary evaluation: Carbon's uint64_t held as its low and high
   * 32-bit halves, as JavaScript has no unboxed 64-bit integer and BigInt allocates.
   *
   * @carbon
   */
  variableMask = { lo: 0, hi: 0 };

  /**
   * The evaluation context Eval refreshes, in place of Carbon's externals array (cpp:572); made once.
   * @type {{controller: object|null, owner: object|null, stateMachine: object|null, action: null, stateTime: number}}
   */
  _context = CjsControllerExpressionProgram.createContext();

  /**
   * Compiles an expression against a state machine or controller.
   *
   * @adapted no overloading: one method takes either source and tells a state machine by DynamicCast; a state machine
   *   with no controller stores null (`?? null`). Parses to an AST program where CcpParser compiles bytecode:
   *   CreateParser's body is inline, the variable view it reads is not handed to the parser, no temp arena is sized
   *   (each call node's value array is sized by the parser instead), the mask is written into the kept halves record
   *   as JavaScript has no unboxed 64-bit integer and BigInt allocates, and a failed parse returns the AST parser's
   *   error where Carbon returns ToString( parsed, expression ).
   * @param {string} expression Source expression.
   * @param {Tr2StateMachine|ITr2ActionController} source Native overload context.
   * @param {object} [functions] Extra JavaScript parser functions.
   * @returns {string} Empty on success, otherwise the compile error.
   * @carbon
   */
  SetExpr(expression, source, functions)
  {
    this.Clear();
    if (Tr2ControllerExpression._isStateMachine(source))
    {
      this.stateMachine = source;
      this.controller = source.GetController() ?? null;
    }
    else
    {
      this.stateMachine = null;
      this.controller = source;
    }

    const variableView = this.controller.GetVariableView();
    this.program = CjsControllerExpressionProgram.Compile(expression, { allowEmpty: false, functions });
    if (this.program.IsValid())
    {
      Tr2ControllerExpression._getVariableMask(this.program, variableView, this.variableMask);
      return "";
    }
    else
    {
      return this.program.error;
    }
  }

  /**
   * Evaluates the compiled expression against the kept context, refreshed with the controller, its owner and the
   * state machine, as Carbon fills its externals array (cpp:565-575).
   *
   * @adapted JavaScript has no by-value pair and an array per call allocates: returns the value, or null where Carbon
   *   returns false; takes no extra buffer, as the actions that pass one in Carbon evaluate their own programs here.
   * @returns {number|null} The value, or null without a controller or a valid program.
   * @carbon
   */
  Eval()
  {
    if (!this.controller || !this.IsExpressionValid())
    {
      return null;
    }

    const context = this._context;
    context.controller = this.controller;
    context.owner = this.controller.GetOwner();
    context.stateMachine = this.stateMachine;
    return Number(this.program.Evaluate(context));
  }

  /**
   * Clears the compiled expression.
   *
   * @adapted retained JS behavior resets variableMask too; native cpp:577-585
   *   leaves that cached mask unchanged. This existing evaluator gap is held. The kept context lets go of the
   *   controller, owner and state machine.
   * @returns {void}
   * @carbon
   */
  Clear()
  {
    this.program = null;
    this.stateMachine = null;
    this.controller = null;
    this.variableMask.lo = 0;
    this.variableMask.hi = 0;
    const context = this._context;
    context.controller = null;
    context.owner = null;
    context.stateMachine = null;
  }

  /**
   * Checks whether the expression compiled successfully.
   *
   * @implemented
   * @returns {boolean} Whether a valid program is retained.
   * @carbon
   */
  IsExpressionValid()
  {
    return this.program !== null && this.program.IsValid();
  }

  /**
   * Gets the variable dirty mask referenced by this expression.
   *
   * @adapted JavaScript has no unboxed 64-bit integer and BigInt allocates: returns the kept { lo, hi } record of
   *   32-bit halves, which the caller reads and neither keeps nor changes.
   * @returns {{lo: number, hi: number}} Cached variable bit mask.
   * @carbon
   */
  GetVariableMask()
  {
    return this.variableMask;
  }

  /**
   * Gets expression term metadata from the linked controller.
   *
   * @adapted CjsControllerExpressionProgram's term table supplies plain records, not Tr2ExpressionTermInfo instances;
   *   returns the list.
   * @param {Array} out Output metadata list.
   * @returns {Array} The supplied list.
   * @carbon
   */
  GetExpressionTermInfo(out)
  {
    CjsControllerExpressionProgram.addControllerTermInfo(out);
    return out;
  }

  /**
   * The ParserObserver's mask (cpp:486-516): one bit per variable of the view the program reads, at its place in
   * the view; 0 when the program calls an impure function or reads a variable beyond bit 63. A name missing from the
   * view also gives 0: Carbon's parse refuses it, and ours, given no view, accepts it.
   * Custom: inspects the retained JavaScript AST adapter instead of native parser bytecode, and writes the mask's
   * 32-bit halves into the caller's record, as JavaScript has no unboxed 64-bit integer and BigInt allocates.
   * @param {CjsControllerExpressionProgram} program Compiled program.
   * @param {Array<{name: string}>} variableView The controller's variable view.
   * @param {{lo: number, hi: number}} out The mask record written.
   * @returns {{lo: number, hi: number}} The mask record.
   * @carbon
   */
  static _getVariableMask(program, variableView, out)
  {
    out.lo = 0;
    out.hi = 0;
    for (const name of program.GetVariableNames())
    {
      const index = variableView.findIndex(entry => entry.name === name);
      if (index < 0 || index >= 64)
      {
        out.lo = 0;
        out.hi = 0;
        return out;
      }
      if (index < 32)
      {
        out.lo = (out.lo | (1 << index)) >>> 0;
      }
      else
      {
        out.hi = (out.hi | (1 << (index - 32))) >>> 0;
      }
    }
    if (program.HasNonPureFunctions())
    {
      out.lo = 0;
      out.hi = 0;
    }
    return out;
  }

  /**
   * Selects the native state-machine overload by nominal class identity.
   * Custom: nominal identity selects between C++ overloads in JavaScript.
   * @param {object|null} value Overload argument.
   * @returns {boolean} Whether the state-machine overload applies.
   */
  static _isStateMachine(value)
  {
    return BeClasses.DynamicCast(value, Tr2StateMachine) !== null;
  }

  /**
   * Native parser buffer slot index.
   *
   * @carbon
   */
  static OWNER_BUFFER_INDEX = 1;

  /**
   * Native parser buffer slot index.
   *
   * @carbon
   */
  static STATE_MACHINE_BUFFER_INDEX = 2;

  /**
   * Native parser buffer slot index.
   *
   * @carbon
   */
  static EXTRA_BUFFER_INDEX = 3;
}
