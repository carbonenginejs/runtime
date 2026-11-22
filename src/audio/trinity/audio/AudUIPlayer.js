// Source: audio/src/AudUIPlayer.h + AudUIPlayer.cpp
import { exposure as be } from "#be";
// Hand-owned since 2026-07-23 (behavior port); the generator skips this file.
// Verify against audio/AudUIPlayer.json.
import { type } from "#schema";
import { AudEmitter } from "./AudEmitter.js";
import { BlueScriptCallback } from "#blue";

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

  _callbackEvents = new Map();

  /** m_callback (BlueScriptCallback) [READWRITE]: the stored script callback, or null. */
  @type.scriptCallback
  get eventSenderCallback()
  {
    return this._eventSenderCallback;
  }

  /** Stores a function (wrapped) or a BlueScriptCallback (BlueScriptCallback.from). */
  set eventSenderCallback(value)
  {
    this._eventSenderCallback = BlueScriptCallback.from(value);
  }

  /** Creates Carbon's fixed-id UI emitter at its authored origin pose. */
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
   */

  HasUsableWorldPosition()
  {
    return false;
  }

  /**
   * Returns the backend play position in milliseconds, or -1 when unavailable.
   *
   * @adapted The injected backend returns the position directly instead of Wwise's
   *   result code and output parameter (audio/src/AudUIPlayer.cpp:76-89). A disabled
   *   manager or absent backend also returns -1.
   * @param {number} playingID Event playing identifier.
   * @returns {number} Elapsed milliseconds, or -1.
   */
  GetEventPlayPosition(playingID)
  {
    if (!this.constructor.manager?.enabled)
    {
      return -1;
    }
    const backend = this.constructor.backend;
    return backend ? backend.GetSourcePlayPosition(playingID) : -1;
  }

  /**
   * Carbon method PostDialogueEvent (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  PostDialogueEvent(eventName)
  {
    return this.constructor.manager?.enabled ? this.PostEvent(eventName, false, 0) : 0;
  }

  /**
   * Posts an event and captures its completion callback by playing ID.
   *
   * The native prefix quirk prepares the name twice (AudUIPlayer.cpp:37-40 and
   * AudGameObjResource.cpp:184,610-619); this implementation prepares it only
   * through PostEvent and therefore does not reproduce that quirk.
   *
   * @adapted Carbon retains one callback event name and reads the current callback
   *   at dispatch (audio/src/AudUIPlayer.cpp:33-48,100-133). JavaScript captures the
   *   callback and posted name for each playing ID, so overlapping requests and
   *   callback replacement do not change earlier registrations. The posted name is
   *   read directly from PostEvent's playing-event record; an authored-name fallback
   *   would conceal a missing record and lose the event prefix. A missing callback
   *   returns zero without Carbon's error log.
   * @param {string} name Event name.
   * @returns {number} Playing identifier, or zero when not posted.
   */
  SendEventWithCallback(name)
  {
    if (!this.constructor.manager?.enabled || !this.eventSenderCallback)
    {
      return 0;
    }
    const callback = this.eventSenderCallback;
    const playingID = this.PostEvent(name, false, 0);
    if (playingID)
    {
      this._callbackEvents.set(playingID, {
        callback,
        eventName: this.GetPlayingEvents().get(playingID)
      });
    }
    return playingID;
  }

  /**
   * Removes the completion registration, runs base bookkeeping, and schedules its callback.
   *
   * @adapted A playing ID replaces Wwise's callback-info structure. Carbon queues
   *   a main-thread callback that reads the player's current callback and event name;
   *   JavaScript queues a microtask with this playing ID's captured registration
   *   (audio/src/AudUIPlayer.cpp:100-133).
   * @param {number} playingID Completed event identifier.
   * @returns {void}
   * @carbon
   */

  EventFinishedCallback(playingID)
  {
    const callbackEvent = this._callbackEvents.get(playingID) ?? null;
    this._callbackEvents.delete(playingID);
    super.EventFinishedCallback(playingID);
    if (callbackEvent)
    {
      queueMicrotask(() => AudUIPlayer._InvokeCallback(callbackEvent.callback, callbackEvent.eventName));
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
