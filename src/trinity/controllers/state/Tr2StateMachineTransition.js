
import { exposure as be } from "#be";
// Source: trinity/trinity/Controllers/Tr2StateMachineTransition.h
// Source: trinity/trinity/Controllers/Tr2StateMachineTransition.cpp
// Source: trinity/trinity/Controllers/Tr2StateMachineTransition_Blue.cpp
import * as CcpLog from "#logging";
import { IsMatch, INotify } from "#blue";
import { type } from "#schema";
import { CjsControllerExpressionProgram } from "../expression/CjsControllerExpressionProgram.js";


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
   * Reads condition validity through the native read-only property.
   *
   * @adapted delegates to the existing lazy JavaScript validity check; reading
   *   this property does not introduce native eager evaluator binding.
   * @returns {boolean} Whether the current condition compiles successfully.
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

  /** m_evaluator's compiled program (Tr2ControllerExpression::m_program). */
  _program = null;

  /** The condition text _program was compiled from. */
  _programSource = null;

  /** The variable names _program references. */
  _variableNames = [];

  /** The function names _program references. */
  _functionNames = [];

  /** Whether m_condition compiled. */
  _isConditionValid = false;

  /**
   * Links this transition to its source state.
   *
   * @adapted no m_evaluator.SetExpr at link: the AST program compiles in Compile on first use.
   * @param {Tr2StateMachineState} state Source state whose machine owns the transition.
   * @returns {void}
   * @carbon
   */
  Link(state)
  {
    this.Unlink();
    this._source = state;
    if (this._source.GetStateMachine())
    {
      this._UpdateDestination();
    }
  }

  /**
   * Unlinks this transition from its source state.
   *
   * @adapted clears the cached AST program and its names where Carbon clears m_evaluator.
   * @returns {void}
   * @carbon
   */
  Unlink()
  {
    this._source = null;
    this._destination = null;
    this._program = null;
    this._programSource = null;
    this._variableNames = [];
    this._functionNames = [];
  }

  /**
   * Carbon OnModified (Tr2StateMachineTransition.cpp:17-37): refreshes the
   * condition or the cached destination. Blue's `name` is m_destinationName.
   *
   * @adapted on a condition change Carbon calls m_evaluator.SetExpr bound to the
   *   source state machine; ours clears the cached program and names, compiles
   *   through CjsControllerExpressionProgram, and updates the variable mask.
   * @param {string} propertyName Exposed authored member name.
   * @returns {boolean} True after the notification is handled.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (!this._source) return true;
    if (IsMatch(propertyName, "condition"))
    {
      this._program = null;
      this._programSource = null;
      this._variableNames = [];
      this._functionNames = [];
      this.Compile();
      this._source.UpdateVariableMask();
    }
    if (IsMatch(propertyName, "name")) this._UpdateDestination();
    return true;
  }

  /**
   * Compiles and caches the transition condition.
   * Custom: the JavaScript AST cache recompiles after direct condition edits.
   * @returns {CjsControllerExpressionProgram} Cached condition program.
   */
  Compile()
  {
    if (!this._program || this._programSource !== this.condition)
    {
      this._program = CjsControllerExpressionProgram.Compile(this.condition, {
        allowEmpty: false
      });
      this._programSource = this.condition;
      this._variableNames = this._program.GetVariableNames();
      this._functionNames = this._program.GetFunctionNames();
      this._isConditionValid = this._program.IsValid();
    }
    return this._program;
  }

  /**
   * Evaluates a linked transition when its referenced variables may have changed.
   *
   * @adapted Uses the runtime AST evaluator and BigInt dirty masks in place of
   *   Carbon's bytecode evaluator and uint64 mask.
   * @param {bigint|number} [variableDirtyMask=0] Changed controller variable bits.
   * @returns {boolean} Whether the current linked condition activates.
   * @carbon
   */
  CanActivate(variableDirtyMask = 0)
  {
    if (!this._source)
    {
      return false;
    }
    // Carbon binds its evaluator to the state machine at Link and CanActivate reads only the evaluator, so a source
    // without a machine, or a machine without a controller, still activates; the context here is built per call.
    const stateMachine = this._source.GetStateMachine();
    const controller = stateMachine ? stateMachine.GetController() : null;
    const owner = controller ? controller.GetOwner() : null;
    const program = this.Compile();
    if (!program.IsValid())
    {
      return false;
    }
    if (!Tr2StateMachineTransition._dirtyMaskMatches(this.GetVariableMask(), variableDirtyMask))
    {
      return false;
    }
    const context = this._getExpressionContext(controller, owner, stateMachine);
    return program.EvaluateBoolean(context);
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
   * @adapted no raw root pointers: returns the source state itself where Carbon returns its GetRawRoot(); while
   *   unlinked returns null, where Carbon dereferences the null m_source.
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
   * Gets the bitmask of controller variables this condition reads, so the owning
   * state can skip evaluation when none of them changed; returns 0 (never skip)
   * when the condition calls an impure function or references a variable that is
   * missing or beyond the 64-bit mask.
   *
   * @adapted no link-time evaluator: builds the mask per call from the AST program's variable names, as a BigInt,
   *   where Carbon returns the m_variableMask its SetExpr stored; returns 0n for no source, no state machine, no
   *   controller, a condition that does not compile or a name the controller's variables lack, where Carbon returns
   *   the mask of the last expression that parsed.
   * @returns {bigint} Relevant variable bits, or zero when evaluation cannot be skipped.
   * @carbon
   */
  GetVariableMask()
  {
    const program = this.Compile();
    if (program.HasNonPureFunctions())
    {
      return 0n;
    }
    // Carbon reads the mask from its link-time evaluator; with no controller to bind variables there is none.
    const stateMachine = this._source ? this._source.GetStateMachine() : null;
    const controller = stateMachine ? stateMachine.GetController() : null;
    if (!controller)
    {
      return 0n;
    }
    const variableView = controller.GetVariableView();
    let mask = 0n;
    for (const name of this._variableNames)
    {
      const variable = variableView.find(value => value.name === name);
      if (variable === undefined || variable.index >= 64)
      {
        return 0n;
      }
      mask |= 1n << BigInt(variable.index);
    }
    return mask;
  }

  /**
   * Checks whether the condition is valid.
   *
   * @adapted retains the lazy JavaScript compilation check, including unlinked
   *   inspection, rather than introducing native eager evaluator lifetime here.
   * @returns {boolean} Whether the authored condition compiles successfully.
   * @carbon
   */
  IsConditionValid()
  {
    return this.Compile().IsValid();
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
   * Evaluates an arbitrary expression against this transition's current context.
   *
   * @adapted no reference out-parameter: returns the number, passed through Number(), and 0 where Carbon returns an
   *   error result: a runtime error with no source, a value error for an expression that does not parse, the empty
   *   expression included; a source with no state machine or controller evaluates against a null controller, where
   *   Carbon dereferences the state machine; Carbon's runtime error for a failed Eval has no counterpart.
   * @param {string} expression Expression to evaluate in the current JS context.
   * @returns {number} Evaluated number, or the retained zero result for invalid compilation.
   */
  EvaluateExpression(expression)
  {
    // Carbon reports "controller needs to be running when evaluating expressions" without a source (cpp:130-133).
    if (!this._source)
    {
      return 0;
    }
    const stateMachine = this._source.GetStateMachine();
    const controller = stateMachine ? stateMachine.GetController() : null;
    const owner = controller ? controller.GetOwner() : null;
    const program = CjsControllerExpressionProgram.Compile(expression, {
      emptyValue: 0
    });
    if (!program.IsValid())
    {
      return 0;
    }
    return Number(program.Evaluate(this._getExpressionContext(controller, owner, stateMachine)));
  }

  /**
   * Gets the evaluator's expression terms, then, once linked, one "Variables" term per variable of the source state
   * machine's controller (cpp:111-126). Carbon dereferences the machine and its controller once a source exists, so
   * a source without either throws here.
   *
   * @adapted
   * @returns {Array<object>} New collection of supported functions and linked variables.
   */
  GetExpressionTermInfo()
  {
    const result = [];
    CjsControllerExpressionProgram.addControllerTermInfo(result);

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
   * Gets variable names referenced by the compiled condition.
   * @returns {Array<string>} Copy of the condition's referenced variable names.
   */
  GetVariableNames()
  {
    this.Compile();
    return this._variableNames.slice();
  }

  /**
   * Gets function names referenced by the compiled condition.
   * @returns {Array<string>} Copy of the condition's referenced function names.
   */
  GetFunctionNames()
  {
    this.Compile();
    return this._functionNames.slice();
  }

  /**
   * Builds the condition evaluation context, delegating to the controller's own
   * GetExpressionContext when it has one and otherwise assembling controller,
   * owner and state machine directly.
   * @param {Tr2Controller|null|undefined} controller Linked expression controller.
   * @param {object|null|undefined} owner Controller owner available to expressions.
   * @param {Tr2StateMachine|null|undefined} stateMachine Linked state-machine context.
   * @returns {object} Context for the JavaScript evaluator.
   */
  _getExpressionContext(controller, owner, stateMachine)
  {
    const runtime = controller;
    if (runtime && runtime.GetExpressionContext)
    {
      return runtime.GetExpressionContext(owner, stateMachine);
    }
    return {
      controller: runtime ?? undefined,
      owner: owner ?? undefined,
      stateMachine: stateMachine
    };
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

  /**
   * Checks whether any variable this condition reads is dirty; an empty variable
   * mask means the condition must always be evaluated.
   * @param {bigint} variableMask Variables referenced by the condition.
   * @param {bigint|number} dirtyVariables Changed controller variable bits.
   * @returns {boolean} Whether the condition must be evaluated.
   */
  static _dirtyMaskMatches(variableMask, dirtyVariables)
  {
    if (variableMask === 0n)
    {
      return true;
    }
    const dirtyMask = typeof dirtyVariables === "bigint" ? dirtyVariables : BigInt(dirtyVariables);
    return (variableMask & dirtyMask) !== 0n;
  }
}

// Native exposure ends at this concrete table (Tr2StateMachineTransition_Blue.cpp).
