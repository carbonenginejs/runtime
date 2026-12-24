// Source: trinity/trinity/Controllers/Tr2StateMachine.h
// Source: trinity/trinity/Controllers/Tr2StateMachine.cpp
import { exposure as be } from "#be";
import * as CcpLog from "#logging";
import { type } from "#schema";
import { UnlinkReason } from "../enums.js";
import { IsMatch, blue, BlueList, IListNotify, ISimTimeRebaseNotify, INotify, CcpTime, BlueClasses } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { Tr2StateMachineState } from "./Tr2StateMachineState.js";


/**
 * Runs one state at a time from an authored state list, entering at the
 * configured start state and following transitions as controller variables
 * change. Its typed BlueList reports explicit list operations to this owner;
 * raw array operations bypass admission and notification.
 */
@be.define({
  name: "Tr2StateMachine",
  // Tr2StateMachine.h:12-15: the C++ base list, in Carbon's order.
  inherit: [ IListNotify, ISimTimeRebaseNotify, INotify ],
  // Tr2StateMachine_Blue.cpp:11-19, in Carbon's order.
  interfaces: [ IListNotify, INotify ],
  // Counted pointers into `states`, which owns the states (Tr2StateMachine.h:45-48).
  notOwned: [
    "currentState",
    "startState"
  ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "states", be.READ | be.PERSIST ],
    [ be.ATTR, "startState", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "currentState", be.READ ]
  ]
})
export class Tr2StateMachine extends IListNotify
{
  /**
   * Detaches this state machine's owned state-list observer.
   * Carbon: ~Tr2StateMachine (trinity/trinity/Controllers/Tr2StateMachine.cpp:18-21).
   * @adapted Explicit observer detach replaces BlueList member destruction (blueexposure/include/BlueListUtil.h:198-204), retaining states.
   * @adapted Native sim-time rebase registration is unsupported and never acquired in this port.
   * @returns {void}
   */
  _Destructor()
  {
    this.states.SetNotify(null);
  }

  /**
   * Owned, ordered list of Tr2StateMachineState references. List operations
   * notify this machine so it can maintain state linkage.
   * @type {BlueList}
   */
  @type.list("Tr2StateMachineState")
  states = new BlueList();

  /**
   * Runtime reference to the selected state, or null when none is running.
   * This reference is not persisted with the authored machine.
   * @type {Tr2StateMachineState|null}
   */
  @type.object.ref("Tr2StateMachineState")
  currentState = null;

  /**
   * Authored entry-state reference used by Start and when removing a state
   * restarts the machine; it refers to the state itself rather than a copy.
   * @type {Tr2StateMachineState|null}
   */


  @type.object.ref("Tr2StateMachineState")
  startState = null;

  /**
   * Authored identifier for this state machine within a controller.
   * @type {string}
   */
  @type.string
  name = "";

  /** @carbon */
  _controller = null;

  /** m_startTime (Be::Time) @carbon */
  _machineStartTime = 0;

  /** @carbon */
  _stateStartTime = 0;

  /**
   * Subscribes this state machine to its owned state list (cpp:13-23).
   * Adapted: explicit constructor identity and class name replace native list
   * template parameters and parent-lock storage; JavaScript owns references.
   */
  constructor()
  {
    super();
    this.states.SetNotify(this);
  }

  /**
   * Links inserted states and restarts the configured start state on removal.
   * Removal restarts even when the removed state was not current or the machine
   * is unlinked; removing the start state retains that current-state reference.
   * Unload, load, move and swap events do not change linkage (cpp:35-69).
   *
   * @adapted exact mapped constructor identity represents native BlueCastPtr.
   * @param {number} event List event flags.
   * @param {number} [_key=0] Unused first key.
   * @param {number} [_key2=0] Unused second key.
   * @param {object|null} [value=null] Inserted or removed object.
   * @param {IList|null} [list=this.states] Emitting list identity.
   * @returns {void}
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = this.states)
  {
    if (list !== this.states)
    {
      return;
    }
    const state = value ? blue.classes.QueryThisInterface(value, Tr2StateMachineState, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
        if (this._controller && state)
        {
          state.Link(this);
        }
        break;
      case BLUELISTEVENT.BELIST_REMOVED:
        if (state)
        {
          if (state === this.currentState)
          {
            state.Stop();
          }
          this.currentState = this.startState;
          this._stateStartTime = blue.os.GetCurrentFrameTime();
          if (this.currentState !== null) this.currentState.Start();
          state.Unlink();
        }
        break;
    }
  }

  /**
   * Relinks the start state after it is modified.
   *
   * @param {string} propertyName Exposed member name.
   * @returns {boolean} True after the notification is handled.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "startState") && this.startState && this._controller) this.startState.Link(this);
    return true;
  }

  /**
   * Rebases runtime timestamps and action simulation time.
   *
   * @implemented
   * @param {number} oldTime Previous simulation time in Blue ticks.
   * @param {number} newTime Replacement simulation time in Blue ticks.
   * @returns {void}
   * @carbon
   */
  OnSimClockRebase(oldTime, newTime)
  {
    const diff = newTime - oldTime;
    this._machineStartTime += diff;
    this._stateStartTime += diff;
    for (let i = 0; i < this.states.length; i++)
    {
      const state = this.states[i];
      state.RebaseSimTime(diff);
    }
  }

  /**
   * Links all states to a controller.
   *
   * @implemented
   * @param {Tr2Controller} controller Controller owning this machine.
   * @returns {void}
   * @carbon
   */
  Link(controller)
  {
    this.Unlink();
    this._controller = controller;
    for (let i = 0; i < this.states.length; i++)
    {
      const state = this.states[i];
      state.Link(this);
    }
  }

  /**
   * Unlinks all states from the current controller.
   *
   * @implemented
   * @param {number} [reason=UnlinkReason.UNLINKING] Native unlink reason.
   * @returns {void}
   * @carbon
   */
  Unlink(reason = UnlinkReason.UNLINKING)
  {
    if (!this._controller)
    {
      return;
    }
    if (reason !== UnlinkReason.DELETING)
    {
      this.Stop();
    }
    for (let i = 0; i < this.states.length; i++)
    {
      const state = this.states[i];
      state.Unlink(reason);
    }
    this._controller = null;
  }

  /**
   * Starts at the configured start state and follows immediate transitions.
   *
   * @adapted JavaScript has no unboxed 64-bit integer and BigInt allocates: the native all-bits uint64 dirty mask is
   *   passed as two all-bits 32-bit halves.
   * @returns {void}
   * @carbon
   */
  Start()
  {
    if (this.currentState || !this._controller)
    {
      return;
    }
    this.currentState = this.startState;
    const now = blue.os.GetCurrentFrameTime();
    this._machineStartTime = now;
    this._stateStartTime = now;
    if (!this.currentState)
    {
      return;
    }
    this.currentState.Start();
    this._FollowTransitions(0xffffffff, 0xffffffff);
  }

  /**
   * Stops the current state.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Stop()
  {
    if (this.currentState)
    {
      this.currentState.Stop();
      this.currentState = null;
    }
    this._machineStartTime = 0;
    this._stateStartTime = 0;
  }

  /**
   * Updates the current state.
   *
   * @adapted JavaScript has no unboxed 64-bit integer and BigInt allocates: the uint64 dirty-variable mask comes as
   *   its low and high 32-bit halves.
   * @param {number} dirtyLo The low 32 bits of the variables changed by the controller.
   * @param {number} dirtyHi The high 32 bits.
   * @returns {void}
   * @carbon
   */
  Update(dirtyLo, dirtyHi)
  {
    if (this.currentState)
    {
      this._FollowTransitions(dirtyLo, dirtyHi);
    }
  }

  /**
   * Gets the linked controller.
   *
   * @implemented
   * @returns {Tr2Controller|null} Linked controller, or null while unlinked.
   * @carbon
   */
  GetController()
  {
    return this._controller;
  }

  /**
   * Gets the active state for JavaScript consumers.
   * @returns {Tr2StateMachineState|null} Current state, or null while stopped.
   */
  GetCurrentState()
  {
    return this.currentState;
  }

  /**
   * Gets a state by index for JavaScript consumers.
   * @param {number} index State list index.
   * @returns {Tr2StateMachineState|null} State, or null outside the list.
   */
  GetState(index)
  {
    return this.states[index] ?? null;
  }

  /**
   * Gets a state by authored name.
   *
   * @implemented
   * @param {string} name Authored state name.
   * @returns {Tr2StateMachineState|null} Matching state, or null when absent.
   * @carbon
   */
  GetStateByName(name)
  {
    return this.states.find(state => state.GetName() === name) ?? null;
  }

  /**
   * Gets seconds since this state machine started: the Blue frame-time
   * difference in ticks, converted with TimeAsFloat (`Tr2StateMachine.cpp:206-209`).
   *
   * @implemented
   * @returns {number} Elapsed seconds, or zero when the timestamp is zero.
   * @carbon
   */
  GetMachineRunTime()
  {
    return this._machineStartTime ? CcpTime.timeAsFloat(blue.os.GetCurrentFrameTime() - this._machineStartTime) : 0;
  }

  /**
   * Gets seconds since the current state started (`Tr2StateMachine.cpp:211-214`).
   *
   * @implemented
   * @returns {number} Elapsed seconds, or zero when the timestamp is zero.
   * @carbon
   */
  GetStateRunTime()
  {
    return this._stateStartTime ? CcpTime.timeAsFloat(blue.os.GetCurrentFrameTime() - this._stateStartTime) : 0;
  }

  /**
   * Gets state runtime through the retained JavaScript convenience name.
   * @returns {number} Elapsed seconds from GetStateRunTime.
   */
  GetStateTime()
  {
    return this.GetStateRunTime();
  }

  /**
   * Advances through as many immediately-satisfied transitions as the current
   * state chain produces, resetting the state start time on each hop; after 10
   * hops it counts revisits and bails out after 20 to break a transition cycle.
   *
   * @adapted native FollowTransitions retains its private JavaScript name; the uint64 masks come and go as their low
   *   and high 32-bit halves, as JavaScript has no unboxed 64-bit integer and BigInt allocates; JavaScript references
   *   hold seen states.
   * @param {number} dirtyLo The low 32 bits of the variables changed, for the first transition.
   * @param {number} dirtyHi The high 32 bits.
   * @returns {void}
   * @carbon
   */
  _FollowTransitions(dirtyLo, dirtyHi)
  {
    let next = this.currentState.Update(dirtyLo, dirtyHi);
    if (!next)
    {
      return;
    }
    const seen = [];
    for (let iteration = 0; next; iteration++)
    {
      if (iteration > 10)
      {
        // Native quirk: append current before incrementing the first next-state
        // record (Tr2StateMachine.cpp:128-145); duplicates remain in the list.
        seen.push({ state: this.currentState, count: 1 });
        const found = seen.find(entry => entry.state === next);
        if (found)
        {
          found.count++;
          if (found.count > 20)
          {
            CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Tr2StateMachine: infinite loop in state machine ${this.name} detected`);
            return;
          }
        }
        else
        {
          seen.push({ state: next, count: 1 });
        }
      }
      this.currentState = next;
      this.currentState.Start();
      this._stateStartTime = blue.os.GetCurrentFrameTime();
      next = this.currentState.Update(0xffffffff, 0xffffffff) ?? null;
    }
  }
}

// Native exposure ends at this concrete table (Tr2StateMachine_Blue.cpp).
