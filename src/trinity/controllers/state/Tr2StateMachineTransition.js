
import { exposure as be } from "#be";
// Source: trinity/trinity/Controllers/Tr2StateMachineTransition.h
// Source: trinity/trinity/Controllers/Tr2StateMachineTransition.cpp
// Source: trinity/trinity/Controllers/Tr2StateMachineTransition_Blue.cpp
import * as CcpLog from "#logging";
import { IsMatch, INotify } from "#blue";
import { type } from "#schema";
import { CjsControllerExpressionEvaluateError } from "../expression/CjsControllerExpressionEvaluateError.js";
import { Tr2ControllerExpression } from "../expression/Tr2ControllerExpression.js";


/**
 * One outgoing edge of a state machine state: evaluates a boolean condition
 * expression and, when it passes, names the destination state to switch to.
 */
@be.define({
  name: "Tr2StateMachineTransition",
  // Tr2StateMachineTransition.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ INotify ],
  // Tr2StateMachineTransition_Blue.cpp:14-33, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "condition", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "isConditionValid" ],
    [ be.METHOD, "GetState", be.WRAP, "GetSource" ],
    [ be.METHOD, "GetExpressionTermInfo", be.WRAP ],
    [ be.METHOD, "IsExpressionValid", be.WRAP ],
    [ be.METHOD, "EvaluateExpression", be.WRAP ]
  ]
})
export class Tr2StateMachineTransition extends INotify
{
  /**
   * Destination state name resolved within the source state's machine.
   * Changing it refreshes the linked transition's destination reference.
   * @type {string}
   */


  @type.string
  name = "";

  /**
   * Controller expression tested to enable this transition; a successful
   * evaluation with a nonzero result permits activation.
   * @type {string}
   */


  @type.string
  condition = "";

  /**
   * Reads condition validity through the native read-only property, which Carbon maps to IsConditionValid
   * (Tr2StateMachineTransition_Blue.cpp:20).
   *
   * @implemented
   * @returns {boolean} Whether the condition compiled when Link or a condition edit last set it.
   */
  @type.boolean
  get isConditionValid()
  {
    return this.IsConditionValid();
  }

  /** @carbon */
  _source = null;

  /** @carbon */
  _destination = null;

  /**
   * m_evaluator: the condition, compiled against the source's state machine by Link and by a condition edit.
   *
   * @carbon
   */
  _evaluator = new Tr2ControllerExpression();

  /**
   * Links this transition to its source state: resolves the destination when the source has a state machine, then
   * compiles the condition against that machine.
   *
   * Fix (Tr2StateMachineTransition.cpp:44-48; Carbon known defect CE-445): Carbon resolves the destination only when
   * the source has a state machine, but compiles the condition against it untested, and dereferences null with no
   * machine or a machine with no controller. Ours compiles only when both exist, so until then the condition is empty
   * and the transition cannot activate.
   *
   * @adapted fixes CE-445: the condition is compiled only when the source's machine and its controller exist
   * @param {Tr2StateMachineState} state Source state whose machine owns the transition.
   * @returns {void}
   * @carbon
   */
  Link(state)
  {
    this.Unlink();

    this._source = state;
    const stateMachine = this._source.GetStateMachine();
    if (stateMachine)
    {
      this._UpdateDestination();
    }
    // Fix (Tr2StateMachineTransition.cpp:48; Carbon known defect CE-445): Carbon compiles against the machine untested.
    if (stateMachine && stateMachine.GetController())
    {
      this._evaluator.SetExpr(this.condition, stateMachine);
    }
  }

  /**
   * Unlinks this transition from its source state and clears the evaluator.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Unlink()
  {
    this._source = null;
    this._destination = null;
    this._evaluator.Clear();
  }

  /**
   * Carbon OnModified (Tr2StateMachineTransition.cpp:17-37): recompiles the
   * condition against the source's state machine and refreshes the source's
   * variable mask, or refreshes the cached destination. Blue's `name` is
   * m_destinationName.
   *
   * @param {string} propertyName Exposed authored member name.
   * @returns {boolean} True after the notification is handled.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body; fixes CE-445: a condition edit compiles
   *   only when the source's machine and its controller exist, and otherwise leaves the condition empty
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (!this._source)
    {
      return true;
    }

    if (IsMatch(propertyName, "condition"))
    {
      // Fix (Tr2StateMachineTransition.cpp:26; Carbon known defect CE-445): Carbon compiles against the machine untested.
      const stateMachine = this._source.GetStateMachine();
      if (stateMachine && stateMachine.GetController())
      {
        this._evaluator.SetExpr(this.condition, stateMachine);
      }
      else
      {
        this._evaluator.Clear();
      }
      if (this._source)
      {
        this._source.UpdateVariableMask();
      }
    }
    else if (IsMatch(propertyName, "name"))
    {
      this._UpdateDestination();
    }
    return true;
  }

  /**
   * Evaluates a linked transition when its referenced variables may have changed (Tr2StateMachineTransition.cpp:72-89).
   *
   * @adapted JavaScript has no unboxed 64-bit integer and BigInt allocates: the dirty mask comes as its low and high
   *   32-bit halves and the skip tests them half by half; Eval's null stands for Carbon's false first.
   * @param {number} dirtyLo The low 32 bits of the changed controller variables.
   * @param {number} dirtyHi The high 32 bits.
   * @returns {boolean} Whether the current linked condition activates.
   * @carbon
   */
  CanActivate(dirtyLo, dirtyHi)
  {
    if (!this._source)
    {
      return false;
    }
    const variableMask = this._evaluator.GetVariableMask();
    if ((variableMask.lo | variableMask.hi) !== 0 && ((variableMask.lo & dirtyLo) | (variableMask.hi & dirtyHi)) === 0)
    {
      return false;
    }
    const value = this._evaluator.Eval();
    if (value === null)
    {
      return false;
    }
    return value !== 0;
  }

  /**
   * Gets the cached destination last resolved by Link or a name notification.
   *
   * @implemented
   * @returns {Tr2StateMachineState|null} Cached destination, or null when unresolved.
   * @carbon
   */
  GetDestination()
  {
    return this._destination;
  }

  /**
   * Gets the source state.
   *
   * @adapted no raw root pointers: returns the source state itself where Carbon returns its GetRawRoot().
   * @returns {Tr2StateMachineState|null} Source state, or null while unlinked.
   */
  GetSource()
  {
    return this._source;
  }

  /**
   * Gets the source state.
   *
   * @adapted native Blue exposes GetSource under this wrapper name.
   * @returns {Tr2StateMachineState|null} Source state, or null while unlinked.
   */
  GetState()
  {
    return this.GetSource();
  }

  /**
   * Gets the bitmask of controller variables the condition reads, as the evaluator's SetExpr stored it, so the owning
   * state can skip evaluation when none of them changed; 0 means never skip.
   *
   * @adapted JavaScript has no unboxed 64-bit integer and BigInt allocates: returns the evaluator's kept { lo, hi }
   *   record of 32-bit halves, which the caller reads and neither keeps nor changes.
   * @returns {{lo: number, hi: number}} Relevant variable bits, or zero when evaluation cannot be skipped.
   * @carbon
   */
  GetVariableMask()
  {
    return this._evaluator.GetVariableMask();
  }

  /**
   * Checks whether the condition compiled when Link or a condition edit last set it.
   *
   * @implemented
   * @returns {boolean} Whether the evaluator holds a valid program.
   * @carbon
   */
  IsConditionValid()
  {
    return this._evaluator.IsExpressionValid();
  }

  /**
   * Checks whether the condition expression is valid.
   *
   * @implemented
   * @param {string} [_attributeName] Ignored native attribute-name argument.
   * @returns {boolean} Current condition validity.
   */
  IsExpressionValid(_attributeName)
  {
    return this.IsConditionValid();
  }

  /**
   * Evaluates an arbitrary expression against the source's state machine in a local evaluator (cpp:128-147).
   *
   * Fix (Tr2StateMachineTransition.cpp:134-135; Carbon known defect CE-445): Carbon uses the source's state machine
   * and its controller untested, and dereferences null with either missing. Ours refuses as Carbon does without a
   * source.
   *
   * @adapted no reference out-parameter: returns the value, and throws each BlueStdResult error as a
   *   CjsControllerExpressionEvaluateError carrying Carbon's message, without its BLUE_STD_RESULT code; fixes CE-445:
   *   a source without a machine or controller is refused as no source is.
   * @param {string} expression Expression to evaluate.
   * @returns {number} The value.
   * @throws {CjsControllerExpressionEvaluateError} With no source, for an expression that does not parse, or when the
   *   evaluation fails.
   */
  EvaluateExpression(expression)
  {
    if (!this._source)
    {
      throw new CjsControllerExpressionEvaluateError({ expression, reason: "controller needs to be running when evaluating expressions" });
    }
    // Fix (Tr2StateMachineTransition.cpp:135; Carbon known defect CE-445): Carbon uses the machine untested.
    const stateMachine = this._source.GetStateMachine();
    if (!stateMachine || !stateMachine.GetController())
    {
      throw new CjsControllerExpressionEvaluateError({ expression, reason: "controller needs to be running when evaluating expressions" });
    }
    const expr = new Tr2ControllerExpression();
    const error = expr.SetExpr(expression, stateMachine);
    if (error !== "")
    {
      throw new CjsControllerExpressionEvaluateError({ expression, reason: error });
    }
    const value = expr.Eval();
    if (value === null)
    {
      throw new CjsControllerExpressionEvaluateError({ expression, reason: "error evaluating expression" });
    }
    return value;
  }

  /**
   * Gets the evaluator's expression terms, then, once linked, one "Variables" term per variable of the source state
   * machine's controller (cpp:111-126). Carbon dereferences the machine and its controller once a source exists, so
   * a source without either throws here.
   *
   * @adapted plain term records, not Tr2ExpressionTermInfo instances; the controller's GetExpressionTermInfo pushes the
   *   per-variable records Carbon's loop over GetVariables pushes.
   * @returns {Array<object>} New collection of supported functions and linked variables.
   */
  GetExpressionTermInfo()
  {
    const result = [];
    this._evaluator.GetExpressionTermInfo(result);

    if (this._source !== null)
    {
      // Tr2Controller::GetExpressionTermInfo (Tr2Controller.cpp:324-330) pushes the same record per variable that
      // Carbon's loop here pushes.
      const controller = this._source.GetStateMachine().GetController();
      controller.GetExpressionTermInfo(result);
    }
    return result;
  }

  /**
   * Carbon's private UpdateDestination (`Tr2StateMachineTransition.cpp:63-70`):
   * looks up the destination state by this transition's `name` on the source
   * state's machine and logs when none matches. The authored name is the
   * destination state name, not a label for the edge; an empty name is looked
   * up like any other, as in the donor.
   *
   * @adapted native UpdateDestination retains its private JavaScript name.
   * @returns {void}
   * @carbon
   */
  _UpdateDestination()
  {
    this._destination = this._source.GetStateMachine().GetStateByName(this.name);
    if (!this._destination)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Invalid destination state name ${this.name} for state machine transition`);
    }
  }
}

// Native exposure ends at this concrete table (Tr2StateMachineTransition_Blue.cpp).
