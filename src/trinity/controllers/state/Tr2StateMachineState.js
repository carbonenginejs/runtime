// Source: trinity/trinity/Controllers/Tr2StateMachineState.h
// Source: trinity/trinity/Controllers/Tr2StateMachineState.cpp
// Source: trinity/trinity/Controllers/Tr2StateMachineState_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch, BlueList, IListNotify, INotify, blue, BlueClasses } from "#blue";
import { type } from "#schema";
import { UnlinkReason } from "../enums.js";
import { BLUELISTEVENT } from "#consts/blue";
import { ITr2ControllerAction } from "../action/ITr2ControllerAction.js";
import { Tr2StateMachineTransition } from "./Tr2StateMachineTransition.js";


/**
 * One state of a Tr2StateMachine: starts and stops its action list on entry and
 * exit, and evaluates its outgoing transitions each update to decide the next
 * state. Its typed BlueLists report explicit list operations to this owner; raw
 * array operations bypass admission and notification.
 */
@be.define({
  name: "Tr2StateMachineState",
  // Tr2StateMachineState.h:14-16: the C++ base list, in Carbon's order.
  inherit: [ IListNotify, INotify ],
  // Tr2StateMachineState_Blue.cpp:13-22, in Carbon's order.
  interfaces: [ IListNotify, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "actions", be.READ | be.PERSIST ],
    [ be.ATTR, "transitions", be.READ | be.PERSIST ],
    [ be.ATTR, "finalizer", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "GetStateMachine", be.WRAP, "GetStateMachinePtr" ]
  ]
})
export class Tr2StateMachineState extends IListNotify
{
  /**
   * Owned, ordered list of ITr2ControllerAction references started on entry
   * and stopped on exit. The same actions can veto an outgoing transition.
   * @type {BlueList}
   */
  @type.list("ITr2ControllerAction")
  actions = new BlueList();

  /**
   * Owned, ordered list of Tr2StateMachineTransition references evaluated
   * to select the next state. This state receives the list's notifications.
   * @type {BlueList}
   */
  @type.list("Tr2StateMachineTransition")
  transitions = new BlueList();

  /**
   * Optional finalizer that can delay leaving this state after action stops
   * have been requested; null permits completion without this check.
   * @type {ITr2StateMachineStateFinalizer|null}
   */


  @type.object.ref("ITr2StateMachineStateFinalizer")
  finalizer = null;

  /**
   * State name matched by machine lookups and transition destinations.
   * @type {string}
   */
  @type.string
  name = "";

  /** @carbon */
  _stateMachine = null;

  /** @carbon */
  _isActive = false;

  /** @carbon */
  _isFinalizing = false;

  /** @carbon */
  _hasBeenVetoed = false;

  /** @carbon */
  _transitionVariableMask = 0n;

  /**
   * Subscribes this state to its action and transition lists (cpp:13-24).
   * Adapted: explicit interface/class identities replace native list template
   * parameters and parent-lock storage; JavaScript owns references.
   */
  constructor()
  {
    super();
    this.actions.SetNotify(this);
    this.transitions.SetNotify(this);
  }

  /**
   * Relinks the finalizer after it is modified.
   *
   * @param {string} propertyName Exposed member name.
   * @returns {boolean} True after the notification is handled.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "finalizer") && this.finalizer && this._stateMachine)
    {
      this.finalizer.Link(this._stateMachine.GetController());
    }
    return true;
  }

  /**
   * Handles Carbon list notifications for action and transition lists.
   *
   * @adapted exact mapped identities represent native BlueCastPtr; helpers split
   *   the two owned-list branches. Bulk, move and swap events do not change linkage.
   * @param {number} event Native list event flags.
   * @param {number} [_key=0] Unused first key.
   * @param {number} [_key2=0] Unused second key.
   * @param {object|null} [value=null] Inserted or removed object.
   * @param {IList|null} [list=null] Emitting list identity.
   * @returns {void}
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if (list === this.actions)
    {
      this._onActionListModified(event, value);
    }
    else if (list === this.transitions)
    {
      this._onTransitionListModified(event, value);
    }
  }

  /**
   * Links transitions, actions, and the finalizer to a state machine.
   * Each action and finalizer resolves the controller through the supplied
   * machine, even when an earlier callback changes this state's linkage.
   *
   * @adapted JavaScript holds the state-machine reference. The existing mask
   *   prepass and postpass are retained; native Link interleaves transition Link
   *   and mask collection, a separate outstanding algorithm difference.
   * @param {Tr2StateMachine} stateMachine Owning state machine.
   * @returns {void}
   * @carbon
   */
  Link(stateMachine)
  {
    this.Unlink();
    this._stateMachine = stateMachine;
    this.UpdateVariableMask();
    for (let i = 0; i < this.transitions.length; i++)
    {
      const transition = this.transitions[i];
      transition.Link(this);
    }
    this.UpdateVariableMask();
    for (let i = 0; i < this.actions.length; i++)
    {
      const action = this.actions[i];
      action.Link(stateMachine.GetController());
    }
    if (this.finalizer)
    {
      this.finalizer.Link(stateMachine.GetController());
    }
  }

  /**
   * Recomputes the combined transition variable mask (Tr2StateMachineState.cpp:136-156).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  UpdateVariableMask()
  {
    this._transitionVariableMask = 0n;
    let hasMask = true;
    for (let i = 0; i < this.transitions.length; i++)
    {
      const mask = Tr2StateMachineState._toBigIntMask(this.transitions[i].GetVariableMask());
      if (mask === 0n)
      {
        hasMask = false;
      }
      else
      {
        this._transitionVariableMask |= mask;
      }
    }
    if (!hasMask)
    {
      this._transitionVariableMask = 0n;
    }
  }

  /**
   * Unlinks transitions, actions, and the finalizer.
   *
   * Fix (Tr2StateMachineState.cpp:160-168, 298-310; Carbon known defect CE-330): in Carbon `Stop` queues each action's
   * stop and `Unlink` then nulls m_stateMachine, which each queued stop checks first, so no action stops. Here `Stop`
   * runs the actions' stops at once (CE-198), before the state machine is cleared.
   *
   * @adapted fixes CE-330 (the actions stop before the state machine is cleared)
   * @param {number} [reason=UnlinkReason.UNLINKING] Native unlink reason.
   * @returns {void}
   * @carbon
   */
  Unlink(reason = UnlinkReason.UNLINKING)
  {
    if (!this._stateMachine)
    {
      return;
    }
    if (reason !== UnlinkReason.DELETING)
    {
      this.Stop();
    }
    this._stateMachine = null;
    for (let i = 0; i < this.transitions.length; i++)
    {
      const transition = this.transitions[i];
      transition.Unlink();
    }
    for (let i = 0; i < this.actions.length; i++)
    {
      const action = this.actions[i];
      action.Unlink();
    }
    if (this.finalizer !== null) this.finalizer.Unlink();
    this._transitionVariableMask = 0n;
  }

  /**
   * Starts each action, then marks the state active
   * (`Tr2StateMachineState.cpp:268-291`).
   *
   * Fix (Tr2StateMachineState.cpp:279-321, trinity 85a2b621; Carbon known defect CE-198): Carbon queues each action's
   * Start through ContinueOnMainThread, so the state's transitions are checked before its actions run; ours starts the
   * actions directly, so the transitions see what the actions set.
   *
   * @adapted fixes CE-198 (the actions start before the state's transitions are checked)
   * @returns {void}
   * @carbon
   */
  Start()
  {
    if (this._isActive)
    {
      return;
    }
    if (this._stateMachine)
    {
      // Fixes CE-198: actions start now, before any transition is evaluated.
      for (let i = 0; i < this.actions.length; i++)
      {
        const action = this.actions[i];
        action.Start(this._stateMachine.GetController());
      }
      this._isActive = true;
      this._isFinalizing = false;
      this._hasBeenVetoed = false;
    }
  }

  /**
   * Stops each action, then asks the finalizer whether the state may leave
   * (`Tr2StateMachineState.cpp:293-321`).
   *
   * Fix (Tr2StateMachineState.cpp:279-321, trinity 85a2b621; Carbon known defect CE-198): Carbon queues each action's
   * Stop through ContinueOnMainThread, so the finalizer and the next transitions are checked before the actions stop;
   * ours stops the actions directly, so they see what the actions set.
   *
   * @adapted fixes CE-198 (the actions stop before the finalizer is asked)
   * @returns {void}
   * @carbon
   */
  Stop()
  {
    if (!this._isActive || this._isFinalizing)
    {
      return;
    }
    if (this._stateMachine)
    {
      // Fixes CE-198: actions stop now, not on the main-thread queue.
      for (let i = 0; i < this.actions.length; i++)
      {
        const action = this.actions[i];
        action.Stop(this._stateMachine.GetController());
      }
      if (this.finalizer)
      {
        if (!this.finalizer.CanTransition(this._stateMachine.GetController()))
        {
          this._isFinalizing = true;
          return;
        }
      }
    }
    this._isActive = false;
  }

  /**
   * Updates transitions and returns the next state when one activates.
   *
   * @adapted BigInt carries the native uint64 dirty-variable mask.
   * @param {bigint|number} [dirtyVariables=0n] Variables changed by the controller.
   * @returns {Tr2StateMachineState|null} Next state, or null while remaining here.
   * @carbon
   */
  Update(dirtyVariables = 0n)
  {
    if (!this._isActive)
    {
      return null;
    }
    // CE-245 quirk (Tr2StateMachineState.cpp:190-203, reproduced): a finalizing state that hands over to `next` stays active
    // and finalizing, so Start returns early when the state is entered again (cpp:266-270) and its actions do not run.
    if (this._isFinalizing)
    {
      const next = this._GetNextState();
      if (!next)
      {
        this._isActive = false;
        this.Start();
      }
      if (!this.finalizer || this.finalizer.CanTransition(this._stateMachine.GetController()))
      {
        return next;
      }
      return null;
    }
    if (this._hasBeenVetoed)
    {
      dirtyVariables = 0xffffffffffffffffn;
    }
    if (this._transitionVariableMask !== 0n && !Tr2StateMachineState._dirtyMaskMatches(this._transitionVariableMask, dirtyVariables))
    {
      return null;
    }
    for (let i = 0; i < this.transitions.length; i++)
    {
      const transition = this.transitions[i];
      if (transition.CanActivate(dirtyVariables) && transition.GetDestination())
      {
        for (let j = 0; j < this.actions.length; j++)
        {
          const action = this.actions[j];
          if (!action.CanTransition())
          {
            this._hasBeenVetoed = true;
            return null;
          }
        }
        this.Stop();
        if (this._isFinalizing)
        {
          return null;
        }
        return transition.GetDestination();
      }
    }
    return null;
  }

  /**
   * Rebases action simulation time.
   *
   * @implemented
   * @param {number} diff Simulation-time offset in Blue ticks.
   * @returns {void}
   * @carbon
   */
  RebaseSimTime(diff)
  {
    for (let i = 0; i < this.actions.length; i++)
    {
      const action = this.actions[i];
      action.RebaseSimTime(diff);
    }
  }

  /**
   * Gets the linked state machine.
   * Carbon: Tr2StateMachineState::GetStateMachine (trinity/trinity/Controllers/Tr2StateMachineState.cpp:258-261), the typed
   * C++ getter. Carbon's exposure row (Tr2StateMachineState_Blue.cpp:22) names "GetStateMachine" but binds it to
   * GetStateMachinePtr, which therefore carries the row.
   *
   * @implemented
   * @returns {Tr2StateMachine|null} Owning machine, or null while unlinked.
   * @carbon
   */
  GetStateMachine()
  {
    return this._stateMachine;
  }

  /**
   * Gets the linked state machine as a raw root.
   * Carbon: Tr2StateMachineState::GetStateMachinePtr (trinity/trinity/Controllers/Tr2StateMachineState.cpp:323-326),
   * the function Carbon's "GetStateMachine" exposure row binds (Tr2StateMachineState_Blue.cpp:22). Native returns the
   * raw root of the held state machine pointer, which in JavaScript is the machine itself.
   *
   * @implemented
   * @returns {Tr2StateMachine|null} Owning machine, or null while unlinked.
   */
  GetStateMachinePtr()
  {
    return this.GetStateMachine();
  }

  /**
   * Gets the authored state name.
   *
   * @implemented
   * @returns {string} Authored state name.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Checks whether actions and the finalizer allow transition.
   * Custom: retained JavaScript convenience permits an absent controller.
   * @param {Tr2Controller|null} [controller=this._getController()] Finalizer context.
   * @returns {boolean} Whether actions and the available finalizer permit exit.
   */
  CanTransition(controller = this._getController())
  {
    for (let i = 0; i < this.actions.length; i++)
    {
      const action = this.actions[i];
      if (!action.CanTransition())
      {
        this._hasBeenVetoed = true;
        return false;
      }
    }
    return !this.finalizer || !controller || this.finalizer.CanTransition(controller);
  }

  /**
   * Finds the destination of the first transition that activates against a fully
   * dirty variable mask, used to resolve where to go once finalizing completes.
   *
   * @adapted native GetNextState retains its private JavaScript name and uses
   *   BigInt for the native all-bits uint64 mask.
   * @returns {Tr2StateMachineState|null} First active destination, or null.
   * @carbon
   */
  _GetNextState()
  {
    for (let i = 0; i < this.transitions.length; i++)
    {
      const transition = this.transitions[i];
      if (transition.CanActivate(0xffffffffffffffffn) && transition.GetDestination())
      {
        return transition.GetDestination();
      }
    }
    return null;
  }

  /**
   * Gets the controller through the linked state machine, or null when this
   * state is unlinked.
   * @returns {Tr2Controller|null} Linked controller, or null while unlinked.
   */
  _getController()
  {
    return this._stateMachine !== null ? this._stateMachine.GetController() : null;
  }

  /**
   * Links and starts an inserted action when the state is already active, or
   * stops and unlinks a removed one.
   * @param {number} event Native list event flags.
   * @param {object|null} value Notification payload.
   * @returns {void}
   */
  _onActionListModified(event, value)
  {
    const action = Tr2StateMachineState._asAction(value);
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
        if (this._stateMachine && action)
        {
          action.Link(this._stateMachine.GetController());
          if (this._isActive)
          {
            action.Start(this._stateMachine.GetController());
          }
        }
        break;
      case BLUELISTEVENT.BELIST_REMOVED:
        if (action)
        {
          if (this._stateMachine && this._isActive)
          {
            action.Stop(this._stateMachine.GetController());
          }
          action.Unlink();
        }
        break;
    }
  }

  /**
   * Links or unlinks a transition as the list changes and recomputes the
   * combined variable mask, which gates whether Update evaluates transitions at
   * all.
   * @param {number} event Native list event flags.
   * @param {object|null} value Notification payload.
   * @returns {void}
   */
  _onTransitionListModified(event, value)
  {
    const transition = Tr2StateMachineState._asTransition(value);
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
        if (this._stateMachine && transition)
        {
          transition.Link(this);
          this.UpdateVariableMask();
        }
        break;
      case BLUELISTEVENT.BELIST_REMOVED:
        if (transition)
        {
          transition.Unlink();
          this.UpdateVariableMask();
        }
        break;
    }
  }

  /**
   * Queries a list payload for the declared action interface.
   * @param {object|null} value Notification payload.
   * @returns {ITr2ControllerAction|null} Exact Blue-query match, or null.
   */
  static _asAction(value)
  {
    return value ? blue.classes.QueryThisInterface(value, ITr2ControllerAction, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
  }

  /**
   * Queries a list payload for the concrete transition interface.
   * @param {object|null} value Notification payload.
   * @returns {Tr2StateMachineTransition|null} Exact Blue-query match, or null.
   */
  static _asTransition(value)
  {
    return value ? blue.classes.QueryThisInterface(value, Tr2StateMachineTransition, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
  }

  /**
   * Coerces a variable mask to BigInt so masks from different sources can be
   * combined exactly.
   * @param {bigint|number} value JavaScript mask representation.
   * @returns {bigint} Mask with exact bitwise operations.
   */
  static _toBigIntMask(value)
  {
    return typeof value === "bigint" ? value : BigInt(value);
  }

  /**
   * Checks whether any variable this state's transitions depend on is marked
   * dirty this frame.
   * @param {bigint} mask Transition variable mask.
   * @param {bigint|number} dirtyVariables Changed controller variables.
   * @returns {boolean} Whether any relevant variable changed.
   */
  static _dirtyMaskMatches(mask, dirtyVariables)
  {
    return (mask & Tr2StateMachineState._toBigIntMask(dirtyVariables)) !== 0n;
  }
}

// Native exposure ends at this concrete table (Tr2StateMachineState_Blue.cpp).
