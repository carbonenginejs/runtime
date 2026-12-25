// Source: trinity/trinity/Curves/TriEventCurve.h
// Source: trinity/trinity/Curves/TriEventCurve.cpp
import { exposure as be } from "#be";
import { ITriFunction, IInitialize, ITriCurveLength, BlueList } from "#blue";
import { meta, type } from "#schema";
import { TRIEXTRAPOLATION } from "#consts/graphics";
import { TriEventKey } from "../key/TriEventKey.js";
import { trinity } from "../../CjsTrinity.js";
import * as CcpLog from "#logging";
import "#consts/graphics/trinityEnums";


/**
 * Time-keyed event track that fires each key once as the playhead passes it,
 * sending a named event to a listener or queueing a callable on the device, and
 * restarting the key cursor when time rewinds or a cycle wraps.
 */
@be.define({
  name: "TriEventCurve",
  // TriEventCurve.h:17-19: the C++ base list, in Carbon's order.
  inherit: [ ITriFunction, IInitialize, ITriCurveLength ],
  // TriEventCurve_Blue.cpp:11-112, in Carbon's order.
  interfaces: [ ITriFunction, IInitialize, ITriCurveLength ],
  // A counted pointer to the listener its events go to (IBlueEventListenerPtr m_eventListener, TriEventCurve.h:71), set
  // by the application and not persisted: ending the curve leaves it alive.
  notOwned: [
    "eventListener"
  ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "time", be.READ ],
    [ be.ATTR, "length", be.READ ],
    [ be.ATTR, "localTime", be.READ ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "keys", be.PERSISTONLY ],
    [ be.ATTR_CHOOSER, "extrapolation", be.READWRITE | be.PERSIST | be.ENUM, "blue.TRIEXTRAPOLATION" ],
    [ be.ATTR, "eventListener", be.READWRITE ],
    [ be.METHOD, "AddKey", be.WRAP ],
    [ be.METHOD, "AddCallableKey", be.WRAP ],
    [ be.METHOD, "RemoveKey", be.WRAP ],
    [ be.METHOD, "GetKeyCount", be.WRAP ],
    [ be.METHOD, "GetKeyValue", be.WRAP ],
    [ be.METHOD, "GetKeyTime", be.WRAP ],
    [ be.METHOD, "SetKeyValue", be.WRAP ],
    [ be.METHOD, "SetKeyTime", be.WRAP ],
    [ be.METHOD, "GetCallableKeyValue", be.WRAP ],
    [ be.METHOD, "GetCallableKeyArgs", be.WRAP ]
  ]
})
@meta.ui({
  deprecated: true
})
export class TriEventCurve extends ITriFunction
{
  /**
   * Calls a key's function with its arguments.
   * Carbon: EventKeyCallback (trinity/trinity/Curves/TriEventCurve.cpp:10-27).
   *
   * @adapted the queue holds the key, where Carbon adds and drops a reference. A throw is logged and the tick goes on;
   *   Carbon goes on too, leaving the error unhandled (cpp:20-23).
   * @param {TriEventKey} key The key that fired.
   * @returns {void}
   */
  static eventKeyCallback(key)
  {
    try
    {
      key.callable(...TriEventCurve._normalizeCallableArgs(key.callableArgs));
    }
    catch (error)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "TriEventCurve: a key's callable threw: %s", error);
    }
  }

  /**
   * Authored name identifying the event track.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Last accepted update time in seconds, retained to detect rewinds; native float64 metadata.
   * @type {number}
   */
  @type.float64
  time = 0;

  /**
   * Cached final key time in seconds; zero prevents event advancement. Native float32 metadata.
   * @type {number}
   */
  @type.float32
  length = 0;

  /**
   * Event-comparison time in seconds: modulo length in cycle mode, otherwise incoming time.
   * Rewind updates leave this cached value unchanged.
   * @type {number}
   */
  @type.float32
  localTime = 0;

  /**
   * Stored string value of the most recently triggered key; native wide string.
   * @type {string}
   */
  @type.wstring
  value = "";

  /**
   * Owned event keys, sorted by key time by initialization and editing helpers.
   * @type {BlueList<TriEventKey>}
   */
  @type.list("TriEventKey")
  keys = new BlueList();

  /**
   * TRIEXTRAPOLATION time-wrapping mode; CYCLE repeats the track and other modes use incoming
   * time unchanged.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Curves/TriEventCurve_Blue.cpp:47); chooser TriExtrapolation (trinity/trinity/TriConstants.cpp:94).
   */
  @type.int32
  @type.enum("blue.TRIEXTRAPOLATION")
  extrapolation = TRIEXTRAPOLATION.TRIEXT_NONE;

  /**
   * Optional recipient of nonempty named events when the triggered key does not take the callable
   * branch.
   * @type {IBlueEventListener|null}
   */
  @type.object.ref("IBlueEventListener")
  eventListener = null;

  /**
   * Index of the next key to dispatch; reset on sorting, rewind or cycle wrap.
   * @type {number}
   */
  _currentKeyIndex = 0;

  /**
   * Advances event time and fires each key the playhead passes.
   *
   * @adapted an index stands in for Carbon's list iterator.
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    if (this.length === 0)
    {
      return;
    }
    const before = this.time;
    this.time = time;
    if (this.time < before)
    {
      this._currentKeyIndex = 0;
      return;
    }
    if (this.extrapolation === TRIEXTRAPOLATION.TRIEXT_CYCLE)
    {
      const localNow = this.time % this.length;
      if (localNow < this.localTime)
      {
        this._currentKeyIndex = 0;
      }
      this.localTime = localNow;
    }
    else
    {
      this.localTime = this.time;
    }
    while (this._currentKeyIndex < this.keys.length && this.localTime >= this.keys[this._currentKeyIndex].time)
    {
      this.FireKey(this.keys[this._currentKeyIndex]);
      this._currentKeyIndex++;
    }
  }

  /**
   * Sorts hydrated keys, rewinds the key cursor and takes the length from the last key.
   * Quirk (TriEventCurve.cpp:186-189; Carbon known defect CE-418) an empty key list leaves length as it was.
   *
   * @adapted an index stands in for Carbon's list iterator.
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    this.keys.Sort((_context, a, b) => a.time < b.time, null);
    this._currentKeyIndex = 0;
    if (this.keys.length > 0)
    {
      this.length = this.keys[this.keys.length - 1].time;
    }
    return true;
  }

  /**
   * Returns the cached track length.
   *
   * @implemented
   * @returns {number} Duration in seconds.
   * @carbon
   */
  Length()
  {
    return this.length;
  }

  /**
   * Sorts constructor-owned keys in place and resets the cursor.
   * Native declares Sort without a donor body; this retained JavaScript helper also resets empty length to zero.
   *
   * @adapted
   * @returns {void}
   * @carbon
   */
  Sort()
  {
    this.keys.Sort((_context, a, b) => a.time < b.time, null);
    this._currentKeyIndex = 0;
    this.length = this.keys.length ? this.keys[this.keys.length - 1].time : 0;
  }

  /**
   * Creates and inserts a named event key.
   *
   * @implemented
   * @param {number} time Key time in seconds.
   * @param {string} eventName Event name.
   * @returns {void}
   */
  AddKey(time, eventName)
  {
    const key = new TriEventKey();
    key.time = time;
    key.value = eventName;
    this.InsertKey(key);
  }

  /**
   * Creates and inserts a callable event key.
   * Carbon: AddCallableKey (trinity/trinity/Curves/TriEventCurve.cpp:134-162).
   * An argument array is kept; any other value, null or undefined included, is wrapped in a one-element array, as
   * Carbon wraps a non-tuple in a one-element tuple.
   *
   * @adapted no Python objects in JavaScript: a function and an argument array stand for Carbon's PyObject callable and tuple.
   * @param {number} time Key time in seconds.
   * @param {Function} callable Function to queue.
   * @param {*} args Callable arguments.
   * @returns {void}
   */
  AddCallableKey(time, callable, args)
  {
    const key = new TriEventKey();
    key.time = time;
    key.callable = callable;
    // TriEventCurve.cpp:147-159: a tuple is kept, anything else (None included) is wrapped in a one-element tuple.
    key.callableArgs = Array.isArray(args) ? args : [ args ];
    this.InsertKey(key);
  }

  /**
   * Inserts a key into the owned typed list, sorts, rewinds the key cursor and takes the length from the last key.
   *
   * @adapted an index stands in for Carbon's list iterator.
   * @param {TriEventKey} key The key.
   * @returns {void}
   * @carbon
   */
  InsertKey(key)
  {
    this.keys.Insert(-1, key);
    this.keys.Sort((_context, a, b) => a.time < b.time, null);
    this._currentKeyIndex = 0;
    this.length = this.keys[this.keys.length - 1].time;
  }

  /**
   * Removes a key, sorts, rewinds the key cursor and takes the length from the last key.
   * Quirk (TriEventCurve.cpp:165-174; Carbon known defect CE-419) there is no range check: an index of -1 reaches
   * BlueList::Remove(-1), which clears every key, and any other bad index removes nothing.
   * Quirk (TriEventCurve.cpp:170-173; Carbon known defect CE-418) removing the last key leaves length as it was.
   *
   * @adapted an index stands in for Carbon's list iterator.
   * @param {number} index Key index.
   * @returns {void}
   */
  RemoveKey(index)
  {
    this.keys.Remove(index);
    this.keys.Sort((_context, a, b) => a.time < b.time, null);
    this._currentKeyIndex = 0;
    if (this.keys.length > 0)
    {
      this.length = this.keys[this.keys.length - 1].time;
    }
  }

  /**
   * Returns the number of event keys.
   *
   * @implemented
   * @returns {number}
   */
  GetKeyCount()
  {
    return this.keys.length;
  }

  /**
   * Returns a key time or zero outside the list.
   *
   * @implemented
   * @param {number} index Key index.
   * @returns {number}
   */
  GetKeyTime(index)
  {
    const key = this.keys[index];
    return key ? key.time : 0;
  }

  /**
   * Returns a key string or an empty string outside the list.
   *
   * @implemented
   * @param {number} index Key index.
   * @returns {string}
   */
  GetKeyValue(index)
  {
    const key = this.keys[index];
    return key ? key.value : "";
  }

  /**
   * Sets an in-range key time, sorts and takes the length from the last key; the key cursor stays where it is.
   *
   * @implemented
   * @param {number} index Key index.
   * @param {number} time Time in seconds.
   * @returns {void}
   */
  SetKeyTime(index, time)
  {
    if (index < this.keys.length && index >= 0)
    {
      this.keys[index].time = time;
      this.keys.Sort((_context, a, b) => a.time < b.time, null);
      this.length = this.keys[this.keys.length - 1].time;
    }
  }

  /**
   * Sets an in-range key event string.
   * JavaScript retains nullish-value coercion to an empty string.
   *
   * @adapted
   * @param {number} index Key index.
   * @param {string|null} value Event name.
   * @returns {void}
   */
  SetKeyValue(index, value)
  {
    if (this.keys[index])
    {
      this.keys[index].value = value ?? "";
    }
  }

  /**
   * Returns a JavaScript callable instead of a Python object.
   *
   * @adapted no Python objects in JavaScript: returns the stored function, and null where Carbon returns None; a key
   *   with no callable also gives null, where Carbon returns its null m_callable.
   * @param {number} index Key index.
   * @returns {Function|null}
   */
  GetCallableKeyValue(index)
  {
    const key = this.keys[index];
    return key ? key.callable : null;
  }

  /**
   * Returns JavaScript arguments instead of a Python tuple.
   *
   * @adapted no Python objects in JavaScript: returns the stored argument array, and null where Carbon returns None;
   *   a key with no arguments also gives null, where Carbon returns its null m_callableArgs.
   * @param {number} index Key index.
   * @returns {*}
   */
  GetCallableKeyArgs(index)
  {
    const key = this.keys[index];
    return key ? key.callableArgs : null;
  }

  /**
   * Fires one key: a callable runs after the device's update, a name goes to the listener.
   * Carbon: the key loop of TriEventCurve::UpdateValue (trinity/trinity/Curves/TriEventCurve.cpp:80-108).
   *
   * @adapted a method of its own.
   * @param {TriEventKey} key Event key.
   * @returns {void}
   */
  FireKey(key)
  {
    this.value = key.value || "";
    if (key.callable)
    {
      // Carbon's PyCallable_Check (cpp:89).
      if (typeof key.callable === "function")
      {
        trinity.device.AddPostUpdateCallback(TriEventCurve.eventKeyCallback, key);
      }
      else
      {
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "TriEventCurve: Key does not hold a callable object");
      }
    }
    else if (this.eventListener && this.value)
    {
      this.eventListener.HandleEvent(this.value);
    }
  }

  /**
   * The argument list eventKeyCallback spreads: a key with no arguments set (null) calls with none, as
   * PyObject_CallObject does with a NULL tuple (TriEventCurve.cpp:14).
   * @param {*} args Input arguments.
   * @returns {Array}
   */
  static _normalizeCallableArgs(args)
  {
    return args === null || args === undefined ? [] : args;
  }

  /**
   * Shared extrapolation constants exposed as a class-level convenience.
   * @type {Object<string, number>}
   */
  static TRIEXTRAPOLATION = TRIEXTRAPOLATION;

}

// Exact native exposure table, with no inherited exposure chain.
