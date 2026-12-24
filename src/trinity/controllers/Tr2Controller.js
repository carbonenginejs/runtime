import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Controllers/Tr2Controller.h
// Source: trinity/trinity/Controllers/Tr2Controller.cpp
// Source: trinity/trinity/Controllers/Tr2Controller_Blue.cpp
import { isPublicName } from "#utils/text";
import { EveChildContainer } from "../eve/child/EveChildContainer.js";
import { Tr2ControllerReference } from "./Tr2ControllerReference.js";
import { Tr2ActionSetValue } from "./action/Tr2ActionSetValue.js";
import { exposure as be } from "#be";
import * as CcpLog from "#logging";
import { type } from "#schema";
import { ClassInfo } from "#exposure/ClassInfo";
import { UnlinkReason } from "./enums.js";
import { blue, BlueList, IListNotify, BlueClasses } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { ContinueOnMainThread } from "../core/continueOnMainThread.js";
import { EveThrottleable } from "../eve/EveThrottleable.js";
import { ITr2ActionController, ITr2Controller } from "./ITr2Controller/index.js";
import { Tr2StateMachine } from "./state/Tr2StateMachine.js";
import { Tr2ControllerFloatVariable } from "./expression/Tr2ControllerFloatVariable.js";
import { Tr2ControllerEventHandler } from "./Tr2ControllerEventHandler.js";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsStopwatch } from "../../global/statistics/CcpStatisticsStopwatch.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";

// Tr2Controller.cpp:12-16: the controllers' statistics, which Tr2TimelineController counts too
// (Tr2TimelineController.cpp:12-16).
export const g_ccpStatistics_controllerUpdateTime = new CcpStaticStatisticsEntry("Trinity/Controllers/UpdateTime", true, CcpStatisticsType_t.CST_TIME, "Cumulative per-frame time for controller update");
export const g_ccpStatistics_controllerUpdateablesTime = new CcpStaticStatisticsEntry("Trinity/Controllers/UpdateablesTime", true, CcpStatisticsType_t.CST_TIME, "Cumulative per-frame time for controller updates tick");
export const g_ccpStatistics_controllerUpdateCount = new CcpStaticStatisticsEntry("Trinity/Controllers/UpdateCount", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of contoller Update calls per frame");
export const g_ccpStatistics_controllerLinkTime = new CcpStaticStatisticsEntry("Trinity/Controllers/LinkTime", false, CcpStatisticsType_t.CST_TIME, "Cumulative time spent in contorller Link calls");
export const g_ccpStatistics_controllerLinkCount = new CcpStaticStatisticsEntry("Trinity/Controllers/LinkCount", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of contoller Link calls");


/**
 * Owns a set of state machines, float variables and event handlers, driving them
 * against a linked owner object on a throttled update.
 *
 * Owns three typed BlueLists subscribed to this controller. Explicit list
 * operations apply native admission and notifications; raw array operations
 * bypass both, as in BlueList. Child helpers notify explicitly.
 * Link binds the owner, variables and children; no Initialize contract is added.
 */
@be.define({
  name: "Tr2Controller",
  // Tr2Controller.h:17-20: the C++ base list, in Carbon's order.
  inherit: [ ITr2ActionController, IListNotify, EveThrottleable ],
  // Tr2Controller_Blue.cpp:15-65, in Carbon's order.
  interfaces: [ ITr2Controller, ITr2ActionController, IListNotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isShared", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stateMachines", be.READ | be.PERSIST ],
    [ be.ATTR, "variables", be.READ | be.PERSIST ],
    [ be.ATTR, "eventHandlers", be.READ | be.PERSIST ],
    [ be.ATTR, "isPlaying", be.READ ],
    [ be.PROP_RO, "callbackCount" ],
    [ be.METHOD, "Start", be.WRAP ],
    [ be.METHOD, "Stop", be.WRAP ],
    [ be.METHOD, "HandleEvent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ],
    [ be.METHOD, "RegisterCallback", be.WRAP ],
    [ be.METHOD, "ClearCallbacks", be.WRAP ],
    [ be.METHOD, "ReLink", be.WRAP ]
  ],
  chainTo: EveThrottleable
})
export class Tr2Controller extends ITr2ActionController
{
  // Inherited from EveThrottleable (trinity/trinity/Eve/SpaceObject/Utils/EveThrottleable.h:17-21)
  /** m_currentUpdateFrequency (float): approximate updates per second while throttled. @type {number} */
  currentUpdateFrequency = 10;

  /** m_updateThrottle: whether frequency-based update throttling is on. @type {boolean} */
  updateThrottle = true;

  /** m_maxUpdateFrequency (uint32): updates per second when the object is very close. @type {number} */
  maxUpdateFrequency = 20;

  /** m_minUpdateFrequency (uint32): updates per second when the object is very far away. @type {number} */
  minUpdateFrequency = 2;

  /**
   * m_nextUpdateTS (Be::Time, Blue 100ns ticks): the actual time before which updates are skipped.
   *
   * @carbon
   */
  _nextUpdateTS = 0;

  /**
   * Detaches this controller's owned list observers.
   * Carbon: ~Tr2Controller, implicit: m_stateMachines, m_variables, m_eventHandlers (trinity/trinity/Controllers/Tr2Controller.h:69-71).
   * @adapted Explicit observer detach replaces implicit BlueList member destruction (blueexposure/include/BlueListUtil.h:198-204), retaining content.
   * @returns {void}
   */
  _Destructor()
  {
    this.stateMachines.SetNotify(null);
    this.variables.SetNotify(null);
    this.eventHandlers.SetNotify(null);
  }

  /** m_stateMachines (PTr2StateMachineVector) [READ, PERSIST] */
  @type.list("Tr2StateMachine")
  stateMachines = new BlueList();

  /** m_variables (PTr2ControllerFloatVariableVector) [READ, PERSIST] */
  @type.list("Tr2ControllerFloatVariable")
  variables = new BlueList();

  /** m_eventHandlers (PTr2ControllerEventHandlerVector) [READ, PERSIST] */
  @type.list("Tr2ControllerEventHandler")
  eventHandlers = new BlueList();

  /** m_isActive (bool) [READ] */
  @type.boolean
  isPlaying = false;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_isShared (bool) [READWRITE, PERSIST] */
  @type.boolean
  isShared = false;

  /** @carbon */
  _updateables = new Set();

  /** The members of _updateables in registration order, for the per-frame walk. */
  _updateableList = [];

  /** @carbon */
  _callbacks = [];

  /** @carbon */
  _variableView = [];

  /** @carbon */
  _variableData = new Float32Array(0);

  /** @carbon */
  _tempArena = new ArrayBuffer(0);

  /**
   * m_dirtyVariables: Carbon's uint64_t as a { lo, hi } holder of 32-bit halves, which the variables' dirty bits are
   * ORed into; JavaScript has no unboxed 64-bit integer and BigInt allocates.
   *
   * @carbon
   */
  _dirtyVariables = {
    lo: 0xffffffff,
    hi: 0xffffffff
  };

  /** @carbon */
  _bindingPathRoots = [];

  /** @carbon */
  _owner = null;

  /**
   * Subscribes the controller to its three owned native lists (cpp:21-33).
   * Adapted: explicit constructor identities/class names replace C++ list
   * template parameters and parent-lock storage; JavaScript owns references.
   */
  constructor()
  {
    super();
    this.stateMachines.SetNotify(this);
    this.variables.SetNotify(this);
    this.eventHandlers.SetNotify(this);
  }

  /**
   * Number of callbacks currently registered (native read-only size_t property).
   * JavaScript array length remains a Number, declared uint64.
   *
   * @implemented
   * @returns {number} Live callback count.
   */
  @type.uint64
  get callbackCount()
  {
    return this.GetCallbackCount();
  }

  /**
   * Returns the current callback-vector size (Tr2Controller.h:63-66).
   *
   * @implemented
   * @returns {number} Number of registered callbacks.
   * @carbon
   */
  GetCallbackCount()
  {
    return this._callbacks.length;
  }

  /**
   * Handles notifications from the three owned lists (cpp:36-109).
   * Only insertion/removal has an effect; unload, load, move and swap are ignored.
   *
   * @adapted exact mapped constructor identities represent native BlueCastPtr.
   * @param {number} event List event flags.
   * @param {number} [_key=0] Unused first key.
   * @param {number} [_key2=0] Unused second key.
   * @param {object|null} [value=null] Inserted or removed object.
   * @param {IList|null} [list=null] Emitting list identity.
   * @returns {void}
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if (list === this.stateMachines)
    {
      this._OnStateMachineListModified(event, value);
    }
    else if (list === this.eventHandlers)
    {
      this._OnEventHandlerListModified(event, value);
    }
    else if (list === this.variables)
    {
      this._OnVariableListModified(event);
    }
  }

  /**
   * Unlinks, rebuilds the variable buffer, then links children to this controller.
   *
   * @adapted Float32Array/index pairs and a { lo, hi } holder replace native float pointers and a uint64_t pointer,
   *   as JavaScript has no unboxed 64-bit integer and BigInt allocates; variable-view records include JS indices.
   * @param {object} owner Object controlled by this instance.
   * @returns {void}
   * @carbon
   */
  Link(owner)
  {
    const linkZone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Controller::Link");
    // Tr2Controller.cpp:116-117.
    g_ccpStatistics_controllerLinkCount.Inc();
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), g_ccpStatistics_controllerLinkTime.GetName());
    const stopwatchStart = CcpStatisticsStopwatch.begin();

    this.Unlink();
    this._variableView = [];
    this._variableData = new Float32Array(this.variables.length);
    for (let i = 0; i < this.variables.length; i++)
    {
      const variable = this.variables[i];
      this._variableView.push({
        name: variable.GetName(),
        index: i,
        offset: i * Float32Array.BYTES_PER_ELEMENT
      });
      variable.SetDestinationBuffer(this._variableData, i);
      if (i < 64)
      {
        variable.SetDirtyMask(this._dirtyVariables, i < 32 ? (1 << i) >>> 0 : 0, i < 32 ? 0 : (1 << (i - 32)) >>> 0);
      }
      else
      {
        variable.SetDirtyMask(null, 0, 0);
      }
    }
    this._owner = owner;
    for (let j = 0; j < this.stateMachines.length; j++)
    {
      const stateMachine = this.stateMachines[j];
      stateMachine.Link(this);
    }
    for (let k = 0; k < this.eventHandlers.length; k++)
    {
      const handler = this.eventHandlers[k];
      handler.Link(this);
    }

    CcpStatisticsStopwatch.end(g_ccpStatistics_controllerLinkTime, stopwatchStart);
    TelemetryZone.end(zone);
    TelemetryZone.end(linkZone);
  }

  /**
   * Stops unless deleting, disconnects children and variable destinations, then drops the owner.
   *
   * @implemented
   * @param {number} [reason=UnlinkReason.UNLINKING] Native unlink reason.
   * @returns {void}
   * @carbon
   */
  Unlink(reason = UnlinkReason.UNLINKING)
  {
    if (!this._owner)
    {
      return;
    }
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Controller::Unlink");
    if (reason !== UnlinkReason.DELETING)
    {
      this.Stop();
    }
    for (let i = 0; i < this.variables.length; i++)
    {
      const variable = this.variables[i];
      variable.SetDestinationBuffer(null);
      variable.SetDirtyMask(null, 0, 0);
    }
    for (let j = 0; j < this.stateMachines.length; j++)
    {
      const stateMachine = this.stateMachines[j];
      stateMachine.Unlink(reason);
    }
    for (let k = 0; k < this.eventHandlers.length; k++)
    {
      const handler = this.eventHandlers[k];
      handler.Unlink();
    }
    this._bindingPathRoots = [];
    this._owner = null;
    TelemetryZone.end(zone);
  }

  /**
   * Relinks the current owner when linked.
   *
   * @implemented
   * @returns {void}
   */
  ReLink()
  {
    const owner = this._owner;
    if (owner)
    {
      this.Link(owner);
    }
  }

  /**
   * Reports whether an owner is retained.
   *
   * @implemented
   * @returns {boolean} Whether Link has run without a following Unlink.
   * @carbon
   */
  IsLinked()
  {
    return this._owner !== null;
  }

  /**
   * Stops any previous run, marks all variables dirty, then starts every state machine.
   *
   * @adapted JavaScript has no unboxed 64-bit integer and BigInt allocates: all 64 dirty bits are set as two 32-bit
   *   halves.
   * @returns {void}
   */
  Start()
  {
    if (this.isPlaying)
    {
      this.Stop();
    }
    this._dirtyVariables.lo = 0xffffffff;
    this._dirtyVariables.hi = 0xffffffff;
    for (let i = 0; i < this.stateMachines.length; i++)
    {
      const stateMachine = this.stateMachines[i];
      stateMachine.Start();
    }
    this.isPlaying = true;
  }

  /**
   * Stops each state machine in list order when playing.
   *
   * @implemented
   * @returns {void}
   */
  Stop()
  {
    if (!this.isPlaying)
    {
      return;
    }
    for (let i = 0; i < this.stateMachines.length; i++)
    {
      const stateMachine = this.stateMachines[i];
      stateMachine.Stop();
    }
    this.isPlaying = false;
  }

  /**
   * Updates state machines, then queues updateables in native order (cpp:230-270).
   * Queued Update receives Blue actual and frame ticks, as Carbon's does.
   *
   * @adapted the dirty mask is a { lo, hi } holder read and passed on as two 32-bit halves, as JavaScript has no
   *   unboxed 64-bit integer and BigInt allocates, and the CCP_STATS counters and timers are omitted.
   * @param {number} [normalizedUpdateFrequency=0.5] Normalized throttle detail.
   * @returns {void}
   * @carbon
   */
  Update(normalizedUpdateFrequency = 0.5)
  {
    if (!this.isPlaying)
    {
      return;
    }
    // Carbon calls EveThrottleable::ShouldSkipUpdate, qualified and non-virtual (Tr2Controller.cpp:238).
    if (EveThrottleable.prototype.ShouldSkipUpdate.call(this, normalizedUpdateFrequency))
    {
      return;
    }
    const currentTime = blue.os.GetActualTime();

    // Tr2Controller.cpp:247-248.
    g_ccpStatistics_controllerUpdateCount.Inc();
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), g_ccpStatistics_controllerUpdateTime.GetName());
    const stopwatchStart = CcpStatisticsStopwatch.begin();

    const dirtyVariables = this._dirtyVariables;
    const dirtyLo = dirtyVariables.lo;
    const dirtyHi = dirtyVariables.hi;
    dirtyVariables.lo = 0;
    dirtyVariables.hi = 0;
    for (let i = 0; i < this.stateMachines.length; i++)
    {
      const stateMachine = this.stateMachines[i];
      stateMachine.Update(dirtyLo, dirtyHi);
    }
    if (this._updateables.size)
    {
      // cpp:259.
      const updateablesZone = TelemetryZone.begin(TrinityTelemetryCategory(), g_ccpStatistics_controllerUpdateablesTime.GetName());
      const updateablesStopwatchStart = CcpStatisticsStopwatch.begin();

      const simTime = blue.os.GetCurrentFrameTime();
      for (let i = 0; i < this._updateableList.length; i++)
      {
        const updateable = this._updateableList[i];
        ContinueOnMainThread(() =>
        {
          updateable.Update(currentTime, simTime);
        });
      }

      CcpStatisticsStopwatch.end(g_ccpStatistics_controllerUpdateablesTime, updateablesStopwatchStart);
      TelemetryZone.end(updateablesZone);
    }

    CcpStatisticsStopwatch.end(g_ccpStatistics_controllerUpdateTime, stopwatchStart);
    TelemetryZone.end(zone);
  }

  /**
   * Carbon ShouldSkipUpdate (EveThrottleable.cpp:16-35): whether this object
   * should skip the current update. Tr2Controller inherits it unchanged.
   *
   * @implemented
   * @param {number} [normalizedUpdateFrequency=0.5] 0..1 detail level between the min and max frequency.
   * @returns {boolean} True to skip this update.
   * @delegates EveThrottleable#ShouldSkipUpdate
   * @carbon
   */
  ShouldSkipUpdate(normalizedUpdateFrequency)
  {
    return EveThrottleable.prototype.ShouldSkipUpdate.call(this, normalizedUpdateFrequency);
  }

  /**
   * Sets the first matching float variable, ignoring absent names.
   *
   * @implemented
   * @param {string} name Variable name.
   * @param {number} value New value.
   * @returns {void}
   * @carbon
   */
  SetVariable(name, value)
  {
    this.SetVariableValue(name, value);
  }

  /**
   * Executes every matching handler in list order while playing.
   *
   * @implemented
   * @param {string} eventName Authored event name.
   * @returns {void}
   */
  HandleEvent(eventName)
  {
    if (!this.isPlaying)
    {
      return;
    }
    for (let i = 0; i < this.eventHandlers.length; i++)
    {
      const handler = this.eventHandlers[i];
      if (handler.GetName() === eventName)
      {
        handler.Execute(this);
      }
    }
  }

  /**
   * Returns the current linked owner.
   *
   * @implemented
   * @returns {object|null} Owner, or null when unlinked.
   */
  GetOwner()
  {
    return this._owner;
  }

  /**
   * Finds the first variable with the exact authored name.
   *
   * @implemented
   * @param {string} name Variable name.
   * @returns {Tr2ControllerFloatVariable|null} Matching variable or null.
   * @carbon
   */
  GetVariableByName(name)
  {
    for (let i = 0; i < this.variables.length; i++)
    {
      if (this.variables[i].GetName() === name) return this.variables[i];
    }
    return null;
  }

  /**
   * Reads the first matching variable.
   *
   * @adapted undefined represents native std::optional<float> absence.
   * @param {string} name Variable name.
   * @returns {number|undefined} Value, or undefined when absent.
   * @carbon
   */
  GetFloatVariableByName(name)
  {
    const variable = this.GetVariableByName(name);
    return variable ? variable.GetValue() : undefined;
  }

  /**
   * Reads a variable value with the existing JavaScript fallback behavior.
   * Custom: Tr2Controller.h/.cpp provide optional GetFloatVariableByName; this
   * retained JS convenience additionally accepts a fallback for absent/null values.
   * @param {string} name Variable name.
   * @param {*} [fallback=0] Result when the variable or its value is absent.
   * @returns {*} Variable value or fallback.
   */
  GetVariableValue(name, fallback = 0)
  {
    const variable = this.GetVariableByName(name);
    if (!variable) return fallback;
    return variable.GetValue() ?? fallback;
  }

  /**
   * Sets a named variable and reports whether it exists.
   * Custom: Carbon SetVariable returns void; this retained JS convenience returns
   * a success boolean and supplies the existing SetVariable implementation.
   * @param {string} name Variable name.
   * @param {number} value New value.
   * @returns {boolean} Whether a matching variable was found.
   */
  SetVariableValue(name, value)
  {
    const variable = this.GetVariableByName(name);
    if (!variable)
    {
      return false;
    }
    variable.SetValue(value);
    return true;
  }

  /**
   * Appends one expression term per variable in list order.
   *
   * @adapted plain JS term records replace Tr2ExpressionTermInfo objects.
   * @param {Array<object>} out Caller-owned term collection.
   * @returns {void}
   * @carbon
   */
  GetExpressionTermInfo(out)
  {
    for (let i = 0; i < this.variables.length; i++)
    {
      const variable = this.variables[i];
      out.push({
        group: "Variables",
        name: variable.GetName(),
        description: "controller variable",
        kind: "variable"
      });
    }
  }

  /**
   * Returns the owned variable list as borrowed storage.
   *
   * @implemented
   * @returns {BlueList} Configured variable list.
   * @carbon
   */
  GetVariables()
  {
    return this.variables;
  }

  /**
   * Returns the parser-facing layout of the current variable buffer.
   *
   * @adapted JS records expose both element index and byte offset.
   * @returns {Array<object>} Borrowed variable layout records.
   * @carbon
   */
  GetVariableView()
  {
    return this._variableView;
  }

  /**
   * Returns the packed variable buffer.
   *
   * @adapted Float32Array replaces the native untyped buffer pointer.
   * @returns {Float32Array} Borrowed variable storage.
   * @carbon
   */
  GetVariableBuffer()
  {
    return this._variableData;
  }

  /**
   * Grows the temporary expression arena when needed.
   *
   * @adapted ArrayBuffer replaces native CcpMallocBuffer scratch storage.
   * @param {number} size Required byte capacity.
   * @returns {void}
   * @carbon
   */
  EnsureTempArenaSize(size)
  {
    if (this._tempArena.byteLength < size)
    {
      this._tempArena = new ArrayBuffer(size);
    }
  }

  /**
   * Returns the current temporary expression arena.
   *
   * @adapted ArrayBuffer replaces the native untyped arena pointer.
   * @returns {ArrayBuffer} Borrowed scratch storage.
   * @carbon
   */
  GetTempArena()
  {
    return this._tempArena;
  }

  /**
   * Lazily collects the owner and variables as named binding roots.
   *
   * @adapted JS references and two-item arrays replace native IRoot pointers/pairs.
   * @returns {Array<Array>} Borrowed name/object pairs.
   * @carbon
   */
  GetBindingPathRoots()
  {
    if (!this._bindingPathRoots.length)
    {
      if (this._owner)
      {
        this._bindingPathRoots.push(["Owner", this._owner]);
      }
      for (let i = 0; i < this.variables.length; i++)
      {
        const variable = this.variables[i];
        this._bindingPathRoots.push([variable.GetName(), variable]);
      }
    }
    return this._bindingPathRoots;
  }

  /**
   * Adds an updateable to the controller set.
   *
   * @implemented
   * @param {ITr2Updateable} updateable Object updated after state machines.
   * @returns {void}
   * @carbon
   */
  RegisterUpdateable(updateable)
  {
    if (this._updateables.has(updateable)) return;
    this._updateables.add(updateable);
    this._updateableList.push(updateable);
  }

  /**
   * Removes an updateable from the controller set.
   *
   * @implemented
   * @param {ITr2Updateable} updateable Previously registered object.
   * @returns {void}
   * @carbon
   */
  UnRegisterUpdateable(updateable)
  {
    if (this._updateables.delete(updateable)) this._updateableList.splice(this._updateableList.indexOf(updateable), 1);
  }

  /**
   * Runs matching callbacks while playing, continuing after reported exceptions.
   *
   * @adapted JS functions and CcpLog replace BlueScriptCallback; the retained JS
   *   return reports whether a match ran, whereas Carbon returns void.
   * @param {string} callbackName Callback name.
   * @returns {boolean} Whether a matching callback was invoked.
   * @carbon
   */
  Callback(callbackName)
  {
    if (!this.isPlaying || !this._callbacks.length)
    {
      return false;
    }
    let called = false;
    const callbacks = this._callbacks;
    for (let i = 0; i < callbacks.length; i++)
    {
      const entry = callbacks[i];
      if (entry.name === callbackName)
      {
        try
        {
          entry.callback();
        }
        catch (error)
        {
          // Carbon CallVoid().ReportException() reports and continues dispatch.
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s %s %s", "Controller callback failed", callbackName, error);
        }
        called = true;
      }
    }
    return called;
  }

  /**
   * Appends a named callback, including an empty name.
   *
   * @adapted stores a JS function instead of BlueScriptCallback and preserves the
   *   existing true return; Carbon returns void.
   * @param {string} callbackName Callback name.
   * @param {Function} callback Function called without arguments.
   * @returns {boolean} Always true after registration.
   */
  RegisterCallback(callbackName, callback)
  {
    this._callbacks.push({
      name: callbackName,
      callback
    });
    return true;
  }

  /**
   * Clears every registered callback.
   *
   * @implemented
   * @returns {void}
   */
  ClearCallbacks()
  {
    this._callbacks = [];
  }

  /**
   * Creates the context consumed by the JavaScript expression evaluator.
   * Custom: Tr2Controller.h/.cpp do not expose this JS evaluator context record.
   * @param {object|null} [owner=this._owner] Expression owner.
   * @param {Tr2StateMachine|null} [stateMachine=null] Expression state machine.
   * @param {object} [extra={}] Additional expression inputs.
   * It carries no time: Carbon's controller expression functions read the clock
   * themselves (`BeOS->GetCurrentFrameTime()`, Tr2ControllerExpression.cpp:241-255,
   * :357-377), and StateTime is the state machine's float run time (:31-34).
   * @returns {object} New context with controller, owner and state machine.
   */
  GetExpressionContext(owner = this._owner, stateMachine = null, extra = {})
  {
    return {
      ...extra,
      controller: this,
      owner,
      stateMachine
    };
  }

  /**
   * Dispatches native state-machine insertion/removal handling (cpp:38-68).
   * Custom: factors OnListModified into a local helper; exact mappings implement
   * BlueCastPtr without admitting a merely similar JavaScript object.
   * @param {number} event List event flags.
   * @param {object|null} value Event object.
   * @returns {void}
   */
  _OnStateMachineListModified(event, value)
  {
    const stateMachine = value ? blue.classes.QueryThisInterface(value, Tr2StateMachine, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
        if (this._owner && stateMachine)
        {
          stateMachine.Link(this);
          if (this.isPlaying)
          {
            stateMachine.Start();
          }
        }
        break;
      case BLUELISTEVENT.BELIST_REMOVED:
        if (stateMachine)
        {
          if (this.isPlaying)
          {
            stateMachine.Stop();
          }
          stateMachine.Unlink();
        }
        break;
    }
  }

  /**
   * Dispatches native event-handler insertion/removal handling (cpp:69-91).
   * Custom: factors OnListModified into a local helper and checks exact exposure.
   * @param {number} event List event flags.
   * @param {object|null} value Event object.
   * @returns {void}
   */
  _OnEventHandlerListModified(event, value)
  {
    const handler = value ? blue.classes.QueryThisInterface(value, Tr2ControllerEventHandler, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
        if (this._owner && handler)
        {
          handler.Link(this);
        }
        break;
      case BLUELISTEVENT.BELIST_REMOVED:
        if (handler) handler.Unlink();
        break;
    }
  }

  /**
   * Stops and relinks on variable insertion/removal (cpp:92-108).
   * Custom: factors this native OnListModified branch into a local helper.
   * Relinking rebuilds index-based destinations; it does not restart playback.
   * @param {number} event List event flags.
   * @returns {void}
   */
  _OnVariableListModified(event)
  {
    const maskedEvent = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (maskedEvent !== BLUELISTEVENT.BELIST_INSERTED && maskedEvent !== BLUELISTEVENT.BELIST_REMOVED)
    {
      return;
    }
    const owner = this._owner;
    if (owner)
    {
      this.Unlink();
      this.Link(owner);
    }
  }

  /**
   * Lists public controllers in a space object's immediate controller scope.
   * Includes overlays, container effect children and supplied driving effects,
   * in that order. Resolves one reference level; unloaded references retain
   * their path. Repeated controllers and authored list indexes are preserved.
   * This inspection policy is ours; native controller exposure has no collector.
   * @param {EveSpaceObject2} object The space object to inspect.
   * @param {EveMultiEffect[]} [effects] Additional driving effects.
   * @returns {{controller: Tr2Controller|null, owner: string, index: number, path: string|null, reference: Tr2ControllerReference|null}[]} Entries.
   */
  static getEntries(object, effects = [])
  {
    const root = object.name || ClassInfo.exposeToBlue(object.constructor).classId;
    const lists = [ [ root, object.controllers ] ];
    for (let i = 0; i < object.overlayEffects.length; i++)
    {
      const overlay = object.overlayEffects[i];
      lists.push([ `${root} / ${overlay.name || "overlay"}`, overlay.controllers ]);
    }
    for (let j = 0; j < object.effectChildren.length; j++)
    {
      const child = object.effectChildren[j];
      const container = BeClasses.DynamicCast(child, EveChildContainer);
      if (container) lists.push([ `${root} / ${container.name || "child"}`, container.controllers ]);
    }
    for (let k = 0; k < effects.length; k++)
    {
      const effect = effects[k];
      lists.push([ effect.name || "effect", effect.controllers ]);
    }
    const entries = [];
    for (let l = 0; l < lists.length; l++)
    {
      const entry = lists[l];
      const owner = entry[0];
      const controllers = entry[1];
      for (let index = 0; index < controllers.length; index++)
      {
        const each = controllers[index];
        const reference = BeClasses.DynamicCast(each, Tr2ControllerReference);
        const controller = BeClasses.DynamicCast(reference ? reference.controller : each, Tr2Controller);
        if (controller && !isPublicName(controller.name)) continue;
        if (controller || reference) entries.push({ controller, owner, index, path: reference && !controller ? reference.path : null, reference });
      }
    }
    return entries;
  }

  /**
   * Lists public events and inferred trigger variables, first name wins.
   * A trigger defaults to zero and every state action assigning its value
   * resets it to zero. This content heuristic is ours, not native execution.
   * Events precede triggers within each controller; controller order is kept.
   * @param {Tr2Controller[]} controllers Controllers to inspect, in order.
   * @returns {{name: string, kind: "event"|"trigger", controller: string, running: boolean}[]} Actions.
   */
  static getActions(controllers)
  {
    const actions = new Map();
    for (let i = 0; i < controllers.length; i++)
    {
      const controller = controllers[i];
      for (let j = 0; j < controller.eventHandlers.length; j++)
      {
        const handler = controller.eventHandlers[j];
        if (isPublicName(handler.name) && !actions.has(handler.name)) actions.set(handler.name, { name: handler.name, kind: "event", controller: controller.name, running: false });
      }
      const resets = new Map();
      for (let m = 0; m < controller.stateMachines.length; m++)
      {
        const machine = controller.stateMachines[m];
        for (let n = 0; n < machine.states.length; n++)
        {
          const state = machine.states[n];
          for (let k = 0; k < state.actions.length; k++)
          {
            const action = state.actions[k];
            const set = BeClasses.DynamicCast(action, Tr2ActionSetValue);
            if (set && set.attribute === "value" && set.path) (resets.get(set.path) ?? resets.set(set.path, []).get(set.path)).push(set.value);
          }
        }
      }
      for (let l = 0; l < controller.variables.length; l++)
      {
        const variable = controller.variables[l];
        const values = resets.get(variable.name);
        if (!isPublicName(variable.name) || variable.defaultValue !== 0 || !values || actions.has(variable.name)) continue;
        if (values.every(value => Number(value) === 0))
          actions.set(variable.name, { name: variable.name, kind: "trigger", controller: controller.name, running: variable.GetValue() !== 0 });
      }
    }
    return [ ...actions.values() ];
  }

}

// Tr2Controller_Blue.cpp:15-19,65 maps this table and chains EveThrottleable.
