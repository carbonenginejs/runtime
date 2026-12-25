// Source: trinity/trinity/Controllers/Tr2TimelineController.h
// Source: trinity/trinity/Controllers/Tr2TimelineController.cpp
import { exposure as be } from "#be";
import * as CcpLog from "#logging";
import { meta, type } from "#schema";
import { blue, CcpTime, ISimTimeRebaseNotify, BlueList } from "#blue";
import { EveThrottleable } from "../../eve/EveThrottleable.js";
import { ITr2Controller, ITr2ActionController } from "../ITr2Controller/index.js";
import { Tr2TimelineEntry } from "./Tr2TimelineEntry.js";
import { UnlinkReason } from "../enums.js";
import { ITr2ControllerAction } from "../action/ITr2ControllerAction.js";
import { Tr2ControllerEventHandler } from "../Tr2ControllerEventHandler.js";
import { Tr2ControllerFloatVariable } from "../expression/Tr2ControllerFloatVariable.js";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { CcpStatisticsStopwatch } from "../../../global/statistics/CcpStatisticsStopwatch.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";
import {
  g_ccpStatistics_controllerLinkCount,
  g_ccpStatistics_controllerLinkTime,
  g_ccpStatistics_controllerUpdateCount,
  g_ccpStatistics_controllerUpdateTime,
  g_ccpStatistics_controllerUpdateablesTime
} from "../Tr2Controller.js";


/**
 * Plays a list of controller actions against a scrubbable timeline, starting and
 * stopping each action as the current time enters and leaves its authored
 * start/end range on an enabled track.
 * @adapted No own teardown hook: native constructor/destructor register/unregister sim-time rebasing (Tr2TimelineController.cpp:38-51); this port acquires no rebase subscription.
 * @adapted Native callback-vector elements release Python references (BlueScriptCallback.cpp:244-247,273-280); this port stores GC-owned functions, not owned callback wrappers or external registrations.
 */
@be.define({
  name: "Tr2TimelineController",
  // Tr2TimelineController.h:27-30: the C++ base list, in Carbon's order.
  inherit: [ ITr2ActionController, ISimTimeRebaseNotify, EveThrottleable ],
  // Tr2TimelineController_Blue.cpp:12-168, in Carbon's order.
  interfaces: [ ITr2Controller, ITr2ActionController ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "variables", be.READ | be.PERSIST ],
    [ be.ATTR, "eventHandlers", be.READ | be.PERSIST ],
    [ be.ATTR, "isPlaying", be.READ ],
    [ be.ATTR, "isPaused", be.READ ],
    [ be.PROP, "time" ],
    [ be.ATTR, "timeScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "actions", be.PERSISTONLY ],
    [ be.ATTR, "entries", be.PERSISTONLY ],
    [ be.METHOD, "Start", be.WRAP ],
    [ be.METHOD, "Stop", be.WRAP ],
    [ be.METHOD, "Pause", be.WRAP ],
    [ be.METHOD, "Resume", be.WRAP ],
    [ be.METHOD, "HandleEvent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ],
    [ be.METHOD, "RegisterCallback", be.WRAP ],
    [ be.METHOD, "ClearCallbacks", be.WRAP ],
    [ be.METHOD, "ReLink", be.WRAP ],
    [ be.METHOD, "GetActionCount", be.WRAP ],
    [ be.METHOD, "GetAction", be.WRAP ],
    [ be.METHOD, "GetActionStartTime", be.WRAP ],
    [ be.METHOD, "GetActionEndTime", be.WRAP ],
    [ be.METHOD, "GetActionTrackID", be.WRAP ],
    [ be.METHOD, "SetActionStartTime", be.WRAP ],
    [ be.METHOD, "SetActionEndTime", be.WRAP ],
    [ be.METHOD, "SetActionTrackID", be.WRAP ],
    [ be.METHOD, "AddAction", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "RemoveAction", be.WRAP ],
    [ be.METHOD, "IsTrackEnabled", be.WRAP ],
    [ be.METHOD, "EnableTrack", be.WRAP ]
  ],
  chainTo: EveThrottleable
})
export class Tr2TimelineController extends ITr2ActionController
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

  /** m_actions (PITr2ControllerActionVector) [PERSISTONLY] */
  @type.list("ITr2ControllerAction")
  actions = new BlueList();

  /** m_entries (PTr2TimelineEntryStructureList) [PERSISTONLY] */
  @type.structList("Tr2TimelineEntry")
  entries = new BlueStructureList(Tr2TimelineEntry);

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_variables (PTr2ControllerFloatVariableVector) [READ, PERSIST] */
  @type.list("Tr2ControllerFloatVariable")
  variables = new BlueList();

  /** m_eventHandlers (PTr2ControllerEventHandlerVector) [READ, PERSIST] */
  @type.list("Tr2ControllerEventHandler")
  eventHandlers = new BlueList();

  /** m_timeScale (float) [READWRITE, PERSIST] */
  @type.float32
  timeScale = 1;

  /** m_isActive (bool) [READ] */
  @type.boolean
  isPlaying = false;

  /** m_isPaused (bool) [READ] */
  @type.boolean
  isPaused = false;

  /** @carbon */
  _owner = null;

  /** @carbon */
  _time = 0;

  /** @carbon */
  _lastUpdateTime = 0;

  /** @carbon */
  _callbacks = [];

  /** @carbon */
  _updateables = new Set();

  /** @carbon */
  _disabledTracks = new Set();

  /** @carbon */
  _variableView = [];

  /** @carbon */
  _variableData = new Float32Array(0);

  /** @carbon */
  _tempArena = new ArrayBuffer(0);

  /** @carbon */
  _bindingPathRoots = [];

  /**
   * Blue property alias for the controller's runtime timeline clock.
   *
   * @returns {number} The timeline time in seconds.
   */
  @type.float32
  get time()
  {
    return this.GetTime();
  }

  /**
   * Sets the Blue timeline-clock alias through Carbon's SetTime path.
   *
   * @param {number} value The timeline time in seconds.
   */
  set time(value)
  {
    this.SetTime(value);
  }

  /**
   * Links actions, variables, and event handlers to an owner.
   *
   * @adapted no raw pointers: the variable data is a Float32Array of the byte size, and each variable takes it and its
   *   element index (the byte offset over 4) where Carbon hands it a float*.
   * @param {object} owner The object the controller is linked to.
   * @carbon
   */
  Link(owner)
  {
    const linkZone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2TimelineController::Link");
    // Tr2TimelineController.cpp:59-60.
    g_ccpStatistics_controllerLinkCount.Inc();
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), g_ccpStatistics_controllerLinkTime.GetName());
    const stopwatchStart = CcpStatisticsStopwatch.begin();

    this.Unlink();

    let offset = 0;
    this._variableView = [];
    for (let i = 0; i < this.variables.length; i++)
    {
      const variable = this.variables[i];
      this._variableView.push({ name: variable.GetName(), buffer: 0, offset });
      offset += Float32Array.BYTES_PER_ELEMENT;
    }
    this._variableData = new Float32Array(offset / Float32Array.BYTES_PER_ELEMENT);
    offset = 0;
    for (let j = 0; j < this.variables.length; j++)
    {
      const variable = this.variables[j];
      variable.SetDestinationBuffer(this._variableData, offset / Float32Array.BYTES_PER_ELEMENT);
      offset += Float32Array.BYTES_PER_ELEMENT;
      variable.SetDirtyMask(null, 0);
    }

    this._owner = owner;
    for (let k = 0; k < this.actions.length; k++)
    {
      const action = this.actions[k];
      action.Link(this);
    }
    for (let l = 0; l < this.eventHandlers.length; l++)
    {
      const handler = this.eventHandlers[l];
      handler.Link(this);
    }

    CcpStatisticsStopwatch.end(g_ccpStatistics_controllerLinkTime, stopwatchStart);
    TelemetryZone.end(zone);
    TelemetryZone.end(linkZone);
  }

  /**
   * Unlinks runtime children and clears owner state.
   *
   * @implemented
   * @param {number} [reason] The UnlinkReason value; DELETING skips stopping the actions.
   * @carbon
   */
  Unlink(reason = UnlinkReason.UNLINKING)
  {
    if (!this._owner)
    {
      return;
    }
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2TimelineController::Unlink");
    if (reason !== UnlinkReason.DELETING)
    {
      this.Stop();
    }
    for (let i = 0; i < this.variables.length; i++)
    {
      const variable = this.variables[i];
      variable.SetDestinationBuffer(null);
      variable.SetDirtyMask(null, 0);
    }
    for (let j = 0; j < this.actions.length; j++)
    {
      const action = this.actions[j];
      action.Unlink();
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
   * Checks whether this timeline is linked.
   *
   * @implemented
   * @returns {boolean} Whether an owner is held.
   * @carbon
   */
  IsLinked()
  {
    return this._owner !== null;
  }

  /**
   * Starts actions already active at the current time.
   *
   * @adapted no ScopedBlockTrap or controller mutex; JavaScript runs actions on one thread.
   */
  @meta.ui({
    icon: "timeline/play.png",
    favorite: true
  })
  Start()
  {
    if (this.isPlaying)
    {
      this.Stop();
    }
    this.isPlaying = true;
    this._lastUpdateTime = blue.os.GetCurrentFrameTime();

    for (let i = 0; i < this.actions.length; i++)
    {
      const action = this.actions[i];
      const entry = this.entries[i];
      if (Tr2TimelineController._inRange(this._time, entry) && this.IsActionEnabled(i))
      {
        action.Start(this);
      }
    }
  }

  /**
   * Stops currently active actions and resets timeline time.
   *
   * @adapted no controller mutex; JavaScript runs actions on one thread.
   */
  @meta.ui({
    icon: "timeline/stop.png",
    favorite: true
  })
  Stop()
  {
    if (!this.isPlaying)
    {
      return;
    }
    for (let i = 0; i < this.actions.length; i++)
    {
      const action = this.actions[i];
      const entry = this.entries[i];
      if (Tr2TimelineController._inRange(this._time, entry) && this.IsActionEnabled(i))
      {
        action.Stop(this);
      }
    }
    this.isPlaying = false;
    this._time = 0;
  }

  /**
   * Advances the timeline by Blue's frame-time delta, converted from ticks with
   * TimeAsFloat, and toggles action activity; updateables receive Blue's
   * actual and frame times in ticks (`Tr2TimelineController.cpp:171-235`).
   *
   * @adapted the action range toggling runs through `_SetTime`, and the
   *   controller mutex and stats scopes are omitted (one JavaScript thread).
   * @param {number} [normalizedUpdateFrequency] 0..1 detail level between the min and max frequency, for the throttle.
   * @carbon
   */
  Update(normalizedUpdateFrequency = 0.5)
  {
    if (!this.isPlaying)
    {
      return;
    }
    // Carbon calls EveThrottleable::ShouldSkipUpdate, qualified and non-virtual (Tr2TimelineController.cpp:178).
    if (EveThrottleable.prototype.ShouldSkipUpdate.call(this, normalizedUpdateFrequency))
    {
      return;
    }
    // Tr2TimelineController.cpp:184-185.
    g_ccpStatistics_controllerUpdateCount.Inc();
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), g_ccpStatistics_controllerUpdateTime.GetName());
    const stopwatchStart = CcpStatisticsStopwatch.begin();

    const simTime = blue.os.GetCurrentFrameTime();
    const dt = CcpTime.timeAsFloat(simTime - this._lastUpdateTime) * this.timeScale;
    this._lastUpdateTime = simTime;
    if (!this.isPaused)
    {
      this._SetTime(this._time + dt, true);
    }
    if (this._updateables.size)
    {
      // cpp:225.
      const updateablesZone = TelemetryZone.begin(TrinityTelemetryCategory(), g_ccpStatistics_controllerUpdateablesTime.GetName());
      const updateablesStopwatchStart = CcpStatisticsStopwatch.begin();

      const realTime = blue.os.GetActualTime();
      for (const updateable of this._updateables)
      {
        updateable.Update(realTime, simTime);
      }

      CcpStatisticsStopwatch.end(g_ccpStatistics_controllerUpdateablesTime, updateablesStopwatchStart);
      TelemetryZone.end(updateablesZone);
    }

    CcpStatisticsStopwatch.end(g_ccpStatistics_controllerUpdateTime, stopwatchStart);
    TelemetryZone.end(zone);
  }

  /**
   * Carbon ShouldSkipUpdate (EveThrottleable.cpp:16-35): whether this object
   * should skip the current update. Tr2TimelineController inherits it unchanged.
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
   * Sets a named variable.
   *
   * @implemented
   * @param {string} name The variable's name.
   * @param {number} value The value.
   * @carbon
   */
  SetVariable(name, value)
  {
    const variable = this.variables.find(item => item.GetName() === name);
    if (variable !== undefined) variable.SetValue(value);
  }

  /**
   * Handles a named event.
   *
   * @implemented
   * @param {string} eventName The event's name; handlers with that name execute while playing.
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
   * Gets the linked owner.
   *
   * @implemented
   * @returns {object|null} The owner, or null when unlinked.
   */
  GetOwner()
  {
    return this._owner;
  }

  /**
   * Invokes callbacks registered for a name.
   *
   * @adapted Invokes stored JavaScript functions and reports exceptions through
   *   CcpLog, preserving Carbon's continuation after a failed callback.
   *   Returns whether a matching callback was invoked; native returns void.
   * @param {string} callbackName The callback name.
   * @returns {boolean} Whether a matching callback was invoked; false when not playing.
   * @carbon
   */
  Callback(callbackName)
  {
    if (!this.isPlaying)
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
   * Registers an updateable object.
   *
   * @implemented
   * @param {object} updateable The object whose Update is called each controller update.
   * @carbon
   */
  RegisterUpdateable(updateable)
  {
    this._updateables.add(updateable);
  }

  /**
   * Unregisters an updateable object.
   *
   * @implemented
   * @param {object} updateable The object to remove.
   * @carbon
   */
  UnRegisterUpdateable(updateable)
  {
    this._updateables.delete(updateable);
  }

  /**
   * Gets named roots for controller binding paths.
   *
   * @adapted no raw root pointers: each pair holds the variable itself where Carbon stores its GetRawRoot().
   * @returns {Array<Array>} Name and object pairs: Owner, then each variable by name.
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
   * Gets a float variable by name.
   *
   * @implemented
   * @param {string} name The variable's name.
   * @returns {number|undefined} The variable's value, or undefined when there is none.
   * @carbon
   */
  GetFloatVariableByName(name)
  {
    const variable = this.variables.find(item => item.GetName() === name);
    return variable !== undefined ? variable.GetValue() : undefined;
  }

  /**
   * Appends expression metadata for variables.
   *
   * @implemented
   * @param {object[]} out The term list each variable's term is appended to.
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
   * Gets expression variable metadata.
   *
   * @implemented
   * @returns {object[]} Each variable's name, buffer (0) and byte offset, as Link writes them.
   * @carbon
   */
  GetVariableView()
  {
    return this._variableView;
  }

  /**
   * Gets expression variable data.
   *
   * @implemented
   * @returns {Float32Array} The variable values.
   * @carbon
   */
  GetVariableBuffer()
  {
    return this._variableData;
  }

  /**
   * Ensures the expression temporary arena is large enough.
   *
   * @implemented
   * @param {number} size The minimum size in bytes.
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
   * Gets the expression temporary arena.
   *
   * @implemented
   * @returns {ArrayBuffer} The arena.
   * @carbon
   */
  GetTempArena()
  {
    return this._tempArena;
  }

  /**
   * Rebases action sim time.
   * Source: trinity/trinity/Controllers/Tr2TimelineController.cpp:366-375
   *
   * @adapted JavaScript numeric timestamps represent native Be::Time values.
   * @param {number} oldTime The sim clock before the rebase, in Blue ticks.
   * @param {number} newTime The sim clock after the rebase, in Blue ticks.
   * @carbon
   */
  OnSimClockRebase(oldTime, newTime)
  {
    const diff = newTime - oldTime;
    this._lastUpdateTime += diff;
    for (let i = 0; i < this.actions.length; i++)
    {
      const action = this.actions[i];
      action.RebaseSimTime(diff);
    }
  }

  /**
   * Gets action count.
   *
   * @implemented
   * @returns {number} The number of actions.
   */
  GetActionCount()
  {
    return this.actions.length;
  }

  /**
   * Gets an action by index (Tr2TimelineController.cpp:382-390).
   *
   * @adapted Carbon's output reference comes back as the return value.
   * @param {number} index Action index.
   * @returns {ITr2ControllerAction} The action.
   * @throws {RangeError} "Index out of range", Carbon's BlueStdResult value error.
   */
  GetAction(index)
  {
    if (!(Number.isInteger(index) && index >= 0 && index < this.actions.length))
    {
      throw new RangeError("Index out of range");
    }
    return this.actions[index];
  }

  /**
   * Gets the timeline start time in seconds of the action at an index
   * (Tr2TimelineController.cpp:392-400).
   *
   * @adapted Carbon's output reference comes back as the return value.
   * @param {number} index Action index.
   * @returns {number} Start time.
   * @throws {RangeError} "Index out of range", Carbon's BlueStdResult value error.
   */
  GetActionStartTime(index)
  {
    if (!(Number.isInteger(index) && index >= 0 && index < this.actions.length))
    {
      throw new RangeError("Index out of range");
    }
    return this._entryAt(index).startTime;
  }

  /**
   * Gets the timeline end time in seconds of the action at an index
   * (Tr2TimelineController.cpp:402-410).
   *
   * @adapted Carbon's output reference comes back as the return value.
   * @param {number} index Action index.
   * @returns {number} End time.
   * @throws {RangeError} "Index out of range", Carbon's BlueStdResult value error.
   */
  GetActionEndTime(index)
  {
    if (!(Number.isInteger(index) && index >= 0 && index < this.actions.length))
    {
      throw new RangeError("Index out of range");
    }
    return this._entryAt(index).endTime;
  }

  /**
   * Gets the track the action at an index belongs to
   * (Tr2TimelineController.cpp:412-420).
   *
   * @adapted Carbon's output reference comes back as the return value.
   * @param {number} index Action index.
   * @returns {number} Track ID.
   * @throws {RangeError} "Index out of range", Carbon's BlueStdResult value error.
   */
  GetActionTrackID(index)
  {
    if (!(Number.isInteger(index) && index >= 0 && index < this.actions.length))
    {
      throw new RangeError("Index out of range");
    }
    return this._entryAt(index).trackID;
  }

  /**
   * Moves an action's start time, starting or stopping the action immediately
   * when the edit changes whether it covers the current time
   * (Tr2TimelineController.cpp:422-447).
   *
   * @adapted no controller mutex; JavaScript runs actions on one thread.
   * @param {number} index Action index.
   * @param {number} startTime New start time.
   * @returns {void}
   * @throws {RangeError} "Index out of range", Carbon's BlueStdResult value error.
   */
  SetActionStartTime(index, startTime)
  {
    if (!(Number.isInteger(index) && index >= 0 && index < this.actions.length))
    {
      throw new RangeError("Index out of range");
    }
    if (this.isPlaying && this.IsActionEnabled(index))
    {
      const entry = this._entryAt(index);
      const wasActive = Tr2TimelineController._inRange(this._time, entry);
      const isActive = Tr2TimelineController._inRange(this._time, {
        startTime,
        endTime: entry.endTime
      });
      if (wasActive && !isActive)
      {
        this.actions[index].Stop(this);
      }
      else if (!wasActive && isActive)
      {
        this.actions[index].Start(this);
      }
    }
    this._entryAt(index).startTime = startTime;
  }

  /**
   * Moves an action's end time, starting or stopping the action immediately when
   * the edit changes whether it covers the current time
   * (Tr2TimelineController.cpp:449-473).
   *
   * @adapted no controller mutex; JavaScript runs actions on one thread.
   * @param {number} index Action index.
   * @param {number} endTime New end time.
   * @returns {void}
   * @throws {RangeError} "Index out of range", Carbon's BlueStdResult value error.
   */
  SetActionEndTime(index, endTime)
  {
    if (!(Number.isInteger(index) && index >= 0 && index < this.actions.length))
    {
      throw new RangeError("Index out of range");
    }
    if (this.isPlaying && this.IsActionEnabled(index))
    {
      const entry = this._entryAt(index);
      const wasActive = Tr2TimelineController._inRange(this._time, entry);
      const isActive = Tr2TimelineController._inRange(this._time, {
        startTime: entry.startTime,
        endTime
      });
      if (wasActive && !isActive)
      {
        this.actions[index].Stop(this);
      }
      else if (!wasActive && isActive)
      {
        this.actions[index].Start(this);
      }
    }
    this._entryAt(index).endTime = endTime;
  }

  /**
   * Reassigns an action to another track, starting or stopping it when the move
   * changes whether its track is enabled while the action covers the current
   * time (Tr2TimelineController.cpp:475-502).
   *
   * @adapted no controller mutex; JavaScript runs actions on one thread.
   * @param {number} index Action index.
   * @param {number} trackID New track ID.
   * @returns {void}
   * @throws {RangeError} "Index out of range", Carbon's BlueStdResult value error.
   */
  SetActionTrackID(index, trackID)
  {
    if (!(Number.isInteger(index) && index >= 0 && index < this.actions.length))
    {
      throw new RangeError("Index out of range");
    }
    const wasEnabled = this.IsActionEnabled(index);
    const entry = this._entryAt(index);
    entry.trackID = trackID;
    const isEnabled = this.IsActionEnabled(index);
    if (this.isPlaying && wasEnabled !== isEnabled && Tr2TimelineController._inRange(this._time, entry))
    {
      if (isEnabled)
      {
        this.actions[index].Start(this);
      }
      else
      {
        this.actions[index].Stop(this);
      }
    }
  }

  /**
   * Appends the action, links it when owned, then appends its timeline entry.
   * Starts it immediately when playback covers its enabled range.
   *
   * @adapted Stores a Tr2TimelineEntry object in place of Carbon's value struct.
   * @param {ITr2ControllerAction|null} action The action; null adds nothing.
   * @param {number} startTime The timeline time the action starts, in seconds.
   * @param {number} endTime The timeline time the action ends, in seconds.
   * @param {number} [trackID] The track the action belongs to.
   */
  AddAction(action, startTime, endTime, trackID = 0)
  {
    if (!action)
    {
      return;
    }
    this.actions.push(action);
    if (this._owner)
    {
      action.Link(this);
    }
    const entry = new Tr2TimelineEntry();
    entry.startTime = startTime;
    entry.endTime = endTime;
    entry.trackID = trackID;
    this.entries.Append(entry);
    if (this.isPlaying && this.IsActionEnabled(this.actions.length - 1) && Tr2TimelineController._inRange(this._time, entry))
    {
      action.Start(this);
    }
  }

  /**
   * Removes an action and its entry, stopping and unlinking only when owned
   * (Tr2TimelineController.cpp:530-553).
   *
   * @adapted no controller mutex; JavaScript runs actions on one thread.
   * @param {number} index Action index.
   * @returns {void}
   * @throws {RangeError} "Index out of range", Carbon's BlueStdResult value error.
   */
  RemoveAction(index)
  {
    if (!(Number.isInteger(index) && index >= 0 && index < this.actions.length))
    {
      throw new RangeError("Index out of range");
    }
    const action = this.actions[index];
    if (this._owner)
    {
      if (this.isPlaying && this.IsActionEnabled(index) && Tr2TimelineController._inRange(this._time, this._entryAt(index)))
      {
        action.Stop(this);
      }
      action.Unlink();
    }
    this.actions.splice(index, 1);
    this.entries.Remove(index);
  }

  /**
   * Checks whether the action's track is enabled
   * (Tr2TimelineController.cpp:555-558). Carbon indexes m_entries unchecked.
   *
   * @implemented
   * @param {number} index Action index.
   * @returns {boolean} Whether the entry's track is enabled.
   * @throws {RangeError} When no entry exists at index.
   * @carbon
   */
  IsActionEnabled(index)
  {
    return !this._disabledTracks.has(this._entryAt(index).trackID);
  }

  /**
   * Checks whether a track is enabled.
   *
   * @implemented
   * @param {number} trackID The track.
   * @returns {boolean} Whether the track is enabled.
   */
  IsTrackEnabled(trackID)
  {
    return !this._disabledTracks.has(trackID);
  }

  /**
   * Enables or disables a track.
   *
   * @adapted no controller mutex; the disabled tracks are a Set where Carbon searches a vector.
   * @param {number} trackID The track.
   * @param {boolean} enable Whether to enable it.
   */
  EnableTrack(trackID, enable)
  {
    const found = this._disabledTracks.has(trackID);
    if (enable)
    {
      if (found)
      {
        this._disabledTracks.delete(trackID);
      }
      else
      {
        return;
      }
    }
    else
    {
      if (!found)
      {
        this._disabledTracks.add(trackID);
      }
      else
      {
        return;
      }
    }
    if (this.isPlaying)
    {
      for (let i = 0; i < this.actions.length; i++)
      {
        const action = this.actions[i];
        const entry = this.entries[i];
        if (Tr2TimelineController._inRange(this._time, entry) && entry.trackID === trackID)
        {
          if (enable)
          {
            action.Start(this);
          }
          else
          {
            action.Stop(this);
          }
        }
      }
    }
  }

  /**
   * Registers a callback.
   *
   * @implemented
   * @param {string} name The callback name.
   * @param {Function} callback The function called by Callback.
   */
  RegisterCallback(name, callback)
  {
    this._callbacks.push({
      name,
      callback
    });
  }

  /**
   * Clears callbacks.
   *
   * @implemented
   */
  ClearCallbacks()
  {
    this._callbacks = [];
  }

  /**
   * Gets current timeline time.
   *
   * @implemented
   * @returns {number} The timeline time in seconds.
   * @carbon
   */
  GetTime()
  {
    return this._time;
  }

  /**
   * Sets current timeline time and toggles action activity.
   *
   * @adapted no controller mutex; the action loop is in _SetTime, which Update shares.
   * @param {number} time The timeline time in seconds; ignored unless playing.
   * @carbon
   */
  SetTime(time)
  {
    if (!this.isPlaying || time === this._time)
    {
      return;
    }
    this._SetTime(time, false);
  }

  /**
   * Sets the current time and reconciles every enabled action against the new
   * time; when includePassedActions is set, an action whose whole range was
   * skipped over in one step is started and stopped back to back so it is not
   * silently missed.
   *
   * @param {number} time The new timeline time in seconds.
   * @param {boolean} includePassedActions Whether actions whose whole range was skipped start and stop.
   * @carbon
   */
  _SetTime(time, includePassedActions)
  {
    const oldTime = this._time;
    this._time = time;
    for (let i = 0; i < this.actions.length; i++)
    {
      if (!this.IsActionEnabled(i))
      {
        continue;
      }
      const entry = this._entryAt(i);
      const wasActive = Tr2TimelineController._inRange(oldTime, entry);
      const isActive = Tr2TimelineController._inRange(this._time, entry);
      if (wasActive && !isActive)
      {
        this.actions[i].Stop(this);
      }
      else if (!wasActive && isActive)
      {
        this.actions[i].Start(this);
      }
      else if (includePassedActions && Tr2TimelineController._crossedRange(oldTime, this._time, entry))
      {
        this.actions[i].Start(this);
        this.actions[i].Stop(this);
      }
    }
  }

  /**
   * Pauses time progression.
   *
   * @implemented
   */
  Pause()
  {
    this.isPaused = true;
  }

  /**
   * Resumes time progression.
   *
   * @implemented
   */
  Resume()
  {
    this.isPaused = false;
  }

  /**
   * Relinks to the current owner.
   *
   * @implemented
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
   * Reads m_entries[index], which Carbon indexes unchecked
   * (BlueStructureList.h:235-238 over std::vector::operator[]). An index with
   * no entry throws instead of reading undefined.
   *
   * @param {number} index Entry index.
   * @returns {Tr2TimelineEntry} The entry parallel to the action at index.
   * @throws {RangeError} When no entry exists at index.
   */
  _entryAt(index)
  {
    const entry = this.entries[index];
    if (entry === undefined)
    {
      throw new RangeError(`Tr2TimelineController: no entry at index ${index}, size is ${this.entries.length}.`);
    }
    return entry;
  }

  /**
   * Checks whether a time falls in an entry's range; the start is inclusive and
   * the end exclusive.
   *
   * @param {number} time The time.
   * @param {{startTime: number, endTime: number}} entry The range.
   * @returns {boolean} Whether the time is in the range.
   */
  static _inRange(time, entry)
  {
    return time >= entry.startTime && time < entry.endTime;
  }

  /**
   * Checks whether an entry's whole range fell inside a single update step,
   * meaning the action was never observed active.
   *
   * @param {number} oldTime The time before the step.
   * @param {number} newTime The time after the step.
   * @param {{startTime: number, endTime: number}} entry The entry's range.
   * @returns {boolean} Whether both ends of the entry fall in the step.
   */
  static _crossedRange(oldTime, newTime, entry)
  {
    const updateRange = { startTime: oldTime, endTime: newTime };
    return Tr2TimelineController._inRange(entry.startTime, updateRange) && Tr2TimelineController._inRange(entry.endTime, updateRange);
  }
}

// Tr2TimelineController_Blue.cpp exposes no initialization or list-notify contract.
