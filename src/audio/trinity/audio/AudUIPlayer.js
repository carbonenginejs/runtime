// Source: audio/src/AudUIPlayer.h + AudUIPlayer.cpp
import { exposure as be } from "#be";
// Hand-owned since 2026-07-23 (behavior port); the generator skips this file.
// Verify against audio/AudUIPlayer.json.
import { type } from "#schema";
import { AudEmitter } from "./AudEmitter.js";
import { BlueScriptCallback } from "#blue";
import * as CcpLog from "#logging";

export const UI_GAME_OBJ_ID = 2;

const FLOAT_MAX = 3.4028234663852886e38;

/**
 * Provides the fixed Carbon UI emitter with dialogue position and completion callbacks.
 *
 * @abstract
 */
@be.define({
  name: "AudUIPlayer",
  abstract: true,
  // AudUIPlayer.h:9: the C++ base list, in Carbon's order.
  inherit: [ AudEmitter ],
  // AudUIPlayer_Blue.cpp:10-42, in Carbon's order.
  members: [
    [ be.METHOD, "SendEventWithCallback", be.WRAP ],
    [ be.METHOD, "PostDialogueEvent", be.WRAP ],
    [ be.METHOD, "GetEventPlayPosition", be.WRAP ],
    [ be.ATTR, "eventSenderCallback", be.READWRITE ]
  ],
  chainTo: AudEmitter
})
export class AudUIPlayer extends AudEmitter
{

  /** Carbon's m_callback storage: a BlueScriptCallback, or null. */
  _eventSenderCallback = null;

  /** m_callbackEventName (std::wstring): the prepared name of the last event posted with a callback. @carbon */
  _callbackEventName = "";

  /**
   * Returns m_callback (BlueScriptCallback) [READWRITE]: the stored script callback, or null.
   *
   * @returns {?BlueScriptCallback} The callback, or null.
   */
  @type.scriptCallback
  get eventSenderCallback()
  {
    return this._eventSenderCallback;
  }

  /**
   * Stores a function (wrapped) or a BlueScriptCallback (BlueScriptCallback.from).
   *
   * @param {Function|BlueScriptCallback|null|undefined} value The callback; null or undefined clears it.
   */
  set eventSenderCallback(value)
  {
    this._eventSenderCallback = BlueScriptCallback.from(value);
  }

  /**
   * Creates Carbon's fixed-id UI emitter at its authored origin pose.
   */
  constructor()
  {
    super(UI_GAME_OBJ_ID);
    this.name = "UI";
    this.additionalCullingWeight = FLOAT_MAX;
    this.SetPosition([ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 0 ]);
  }

  /**
   * The UI player has no world placement. Source: AudUIPlayer.cpp:20-23 (commit 2756050).
   *
   * @implemented
   * @carbon
   * @returns {boolean} False.
   */
  HasUsableWorldPosition()
  {
    return false;
  }

  /**
   * Returns the backend play position in milliseconds, or -1 when unavailable.
   *
   * @adapted The injected backend returns the position directly instead of Wwise's
   *   result code and output parameter (audio/src/AudUIPlayer.cpp:76-89). An absent
   *   or disabled manager also returns -1.
   * @param {number} playingID Event playing identifier.
   * @returns {number} Elapsed milliseconds, or -1.
   */
  GetEventPlayPosition(playingID)
  {
    const manager = this.constructor.manager;
    if (manager === null || !manager.enabled)
    {
      return -1;
    }
    return this.constructor.backend.GetSourcePlayPosition(playingID);
  }

  /**
   * Carbon method PostDialogueEvent (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {string} eventName The event's name.
   * @returns {number} The playing ID, or 0 when the manager is absent or not enabled or the post failed.
   */
  PostDialogueEvent(eventName)
  {
    const manager = this.constructor.manager;
    return manager !== null && manager.enabled ? this.PostEvent(eventName, false, 0) : 0;
  }

  /**
   * Posts an event whose completion calls m_callback with the event's name (AudUIPlayer.cpp:33-48). Without a
   * callback it logs and posts nothing.
   *
   * Fix (AudUIPlayer.cpp:37-40, AudGameObjResource.cpp:184, 610-619; Carbon known defect CE-325): Carbon prepares the
   * name here and again in PostEvent, so a nonempty prefix is applied twice, the posted event is not the one asked
   * for, and the completion callback does not run. Here the prepared name is posted with the prefix bypassed.
   *
   * @adapted fixes CE-325 (the prepared name is posted without a second prefix)
   * @param {string} name Event name.
   * @returns {number} Playing identifier, or zero when not posted.
   * @carbon
   */
  SendEventWithCallback(name)
  {
    const manager = this.constructor.manager;
    if (manager !== null && manager.enabled)
    {
      this._callbackEventName = this.PrepareEvent(name, false);
      if (this._eventSenderCallback)
      {
        return this.PostEvent(this._callbackEventName, true, 0);
      }
      CcpLog.CCP_LOGERR("SendEventWithCallback called without any callback function set");
    }
    return 0;
  }

  /**
   * Runs the base bookkeeping, then queues m_callback when the finished event is the one posted with a callback
   * (AudUIPlayer.cpp:113-133). The queued call reads the player's callback and event name when it runs, as
   * PropagatePythonCallback does (cpp:100-104).
   *
   * @adapted A playing ID replaces Wwise's callback-info structure, and a microtask the main-thread queue.
   * @param {number} playingID Completed event identifier.
   * @returns {void}
   * @carbon
   */
  EventFinishedCallback(playingID)
  {
    const eventName = this._playingEvents.get(playingID) ?? "";
    super.EventFinishedCallback(playingID);
    if (this._eventSenderCallback && eventName === this._callbackEventName)
    {
      queueMicrotask(() => AudUIPlayer._InvokeCallback(this._eventSenderCallback, this._callbackEventName));
    }
  }

  /**
   * Invokes one UI completion callback.
   * Carbon PropagatePythonCallback (AudUIPlayer.cpp:100-104) calls CallVoid.
   *
   * @param {BlueScriptCallback} callback Completion callback.
   * @param {string} eventName Completed event name.
   * @returns {void}
   */
  static _InvokeCallback(callback, eventName)
  {
    callback.CallVoid(eventName);
  }

}
