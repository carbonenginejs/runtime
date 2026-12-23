import { meta } from "#schema";
// Source: audio/src/AudActionLog.h + AudActionLog.cpp
// Hand-owned behavior port. Verify against audio/AudActionLogCB.json and the
// AudActionRecord*.json schema documents.

import { AudActionRecord } from "./AudActionRecord.js";

/**
 * Records one event post with time, emitter, playing, event, and name identities.
 *
 * @carbon
 */
export class AudActionRecordPostEvent extends AudActionRecord
{

  /**
   * Carbon's `m_time` (AudActionLog.h:20); the constructor's default argument (AudActionLog.h:26).
   *
   * @carbon
   */
  time = 0;

  /**
   * Carbon's `m_emitterID` (AudActionLog.h:21); the constructor's default argument (AudActionLog.h:26).
   *
   * @carbon
   */
  emitterID = 0;

  /**
   * Carbon's `m_playID` (AudActionLog.h:22); the constructor's default argument (AudActionLog.h:26).
   *
   * @carbon
   */
  playID = 0;

  /**
   * Carbon's `m_eventID` (AudActionLog.h:23); the constructor's default argument (AudActionLog.h:26).
   *
   * @carbon
   */
  eventID = 0;

  /**
   * Carbon's `m_name` (AudActionLog.h:24); the constructor's default argument (AudActionLog.h:26).
   *
   * @carbon
   */
  name = "";

  /**
   * Creates one event-post record.
   *
   * @param {number} [time=0] The record's time stamp.
   * @param {number} [emitterID=0] The game object's ID.
   * @param {number} [playID=0] The playing ID.
   * @param {number} [eventID=0] The event's ID.
   * @param {string} [name=""] The full event name.
   */
  constructor(time = 0, emitterID = 0, playID = 0, eventID = 0, name = "")
  {
    super();
    this.time = time;
    this.emitterID = emitterID;
    this.playID = playID;
    this.eventID = eventID;
    this.name = String(name);
  }

  /**
   * Returns the record as Carbon's Python-bridge tuple.
   *
   * @adapted a JavaScript array stands in for the Python tuple Carbon builds with Py_BuildValue.
   * @carbon
   * @returns {Array<string|number>} The record type's name, then the time, emitter ID, playing ID, event ID and event
   *   name.
   */
  ToPyObject()
  {
    return [ "AudActionRecordPostEvent", this.time, this.emitterID, this.playID, this.eventID, this.name ];
  }

}

meta.define({
  name: "AudActionRecordPostEvent",
  chainTo: AudActionRecord
})(AudActionRecordPostEvent);
// Carbon gives AudActionRecordPostEvent no ClassInfo, so this chain is ours.
